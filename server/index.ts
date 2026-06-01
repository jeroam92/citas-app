import express from "express";
import cors from "cors";
import nodemailer from "nodemailer";
import { Pool } from "pg";
import ical from "node-ical";

const app = express();
app.use(express.json());
app.use(cors());

// ────────────────────────────────────────────────────────────────────────────
// PERSONALIZACIÓN — cambia OWNER_NAME en tu .env para que el email a la
// persona invitada diga "Tienes una cita con <OWNER_NAME>".
// ────────────────────────────────────────────────────────────────────────────
const OWNER_NAME     = process.env.OWNER_NAME     ?? "Tu persona especial";
const OWNER_EMAIL    = process.env.OWNER_EMAIL    ?? "";
const GCAL_ICAL_URL  = process.env.GCAL_ICAL_URL  ?? "";

// Duración de cada tipo de cita en horas
const TIPO_DURATION: Record<string, number> = {
  cine:   4,
  cafe:   2,
  comida: 3,
  cena:   3,
  ruta:   7,
};

// ── PostgreSQL ────────────────────────────────────────────────────────────────
const pool = new Pool({ connectionString: process.env.DATABASE_URL });

async function initDb(): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS citas (
      id            SERIAL PRIMARY KEY,
      nombre        TEXT        NOT NULL,
      email_persona TEXT,
      tipo          TEXT        NOT NULL,
      preferencias  TEXT,
      fecha         TIMESTAMPTZ NOT NULL,
      accepted_at   TIMESTAMPTZ NOT NULL,
      created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    ALTER TABLE citas ADD COLUMN IF NOT EXISTS email_persona TEXT;
  `);
  console.log("✅ DB lista");
}

initDb().catch((err: Error) => {
  console.error("❌ Error inicializando DB:", err.message);
  process.exit(1);
});

// ── SMTP ──────────────────────────────────────────────────────────────────────
const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: Number(process.env.SMTP_PORT ?? 587),
  secure: Number(process.env.SMTP_PORT) === 465,
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
});

// ── Helpers ───────────────────────────────────────────────────────────────────
const TIPO_LABELS: Record<string, string> = {
  cine:   "Cine 🎬",
  cafe:   "Café ☕",
  comida: "Comida 🍽️",
  cena:   "Cena 🌙",
  ruta:   "Ruta 🥾",
};

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString("es-ES", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function buildGCalUrl(title: string, start: Date, durationHours: number, details: string): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const fmt = (d: Date) =>
    `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}` +
    `T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}00Z`;
  const end = new Date(start.getTime() + durationHours * 3_600_000);
  const params = new URLSearchParams({
    action:  "TEMPLATE",
    text:    title,
    dates:   `${fmt(start)}/${fmt(end)}`,
    details,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

function gcalButton(url: string): string {
  return `
    <div style="text-align:center;margin:20px 0">
      <a href="${url}"
         style="display:inline-block;background:#4285F4;color:white;padding:12px 28px;
                border-radius:24px;text-decoration:none;font-weight:bold;font-size:14px;
                font-family:'Segoe UI',sans-serif">
        📅 Añadir al Google Calendar
      </a>
    </div>`;
}

function baseEmailWrapper(content: string): string {
  return `
    <div style="font-family:'Segoe UI',sans-serif;max-width:520px;margin:0 auto;
                padding:32px 24px;background:#fff5f6;border-radius:24px">
      ${content}
      <p style="text-align:center;color:#fb7185;margin-top:24px;font-size:13px">
        💕 Nos vemos pronto
      </p>
    </div>`;
}

// ── Routes ────────────────────────────────────────────────────────────────────
app.get("/api/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.get("/api/info", (_req, res) => {
  res.json({ ownerName: OWNER_NAME, ownerEmail: OWNER_EMAIL });
});

// ── Busy slots desde Google Calendar público (iCal) ───────────────────────────
interface BusySlot { start: string; end: string }

app.get("/api/busy-slots", async (req, res) => {
  if (!GCAL_ICAL_URL) {
    res.json({ slots: [] });
    return;
  }

  const from = new Date((req.query.from as string) ?? new Date().toISOString());
  const to   = new Date((req.query.to   as string) ?? new Date(Date.now() + 120 * 24 * 3_600_000).toISOString());

  try {
    const events = await ical.async.fromURL(GCAL_ICAL_URL);
    const slots: BusySlot[] = [];

    for (const event of Object.values(events)) {
      if (event.type !== "VEVENT") continue;

      const evStart = event.start as Date;
      const evEnd   = event.end   as Date;

      // Evento con regla de recurrencia
      if (event.rrule) {
        const occurrences = event.rrule.between(from, to, true);
        const duration    = evEnd.getTime() - evStart.getTime();
        for (const occ of occurrences) {
          slots.push({
            start: occ.toISOString(),
            end:   new Date(occ.getTime() + duration).toISOString(),
          });
        }
        continue;
      }

      // Evento simple: solo incluir si se solapa con el rango pedido
      if (evStart < to && evEnd > from) {
        slots.push({ start: evStart.toISOString(), end: evEnd.toISOString() });
      }
    }

    res.json({ slots });
  } catch (err) {
    console.error("❌ Error leyendo iCal:", (err as Error).message);
    res.json({ slots: [] }); // degradación graceful: si falla, no bloquea nada
  }
});

// ── POST /api/cita ─────────────────────────────────────────────────────────────
interface CitaBody {
  nombre:        string;
  emailPersona?: string | null;
  tipo:          string;
  preferencias?: string;
  fecha:         string;
  acceptedAt?:   string;
}

app.post("/api/cita", async (req, res) => {
  const { nombre, emailPersona, tipo, preferencias, fecha, acceptedAt } = req.body as CitaBody;

  if (!nombre || !tipo || !fecha) {
    res.status(400).json({ error: "Faltan campos obligatorios" });
    return;
  }

  // Save to PostgreSQL
  try {
    await pool.query(
      `INSERT INTO citas (nombre, email_persona, tipo, preferencias, fecha, accepted_at)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [nombre, emailPersona ?? null, tipo, preferencias ?? null, fecha, acceptedAt ?? new Date().toISOString()]
    );
    console.log(`📅 Cita guardada: ${nombre} → ${tipo} el ${fecha}`);
  } catch (err) {
    const e = err as Error;
    console.error("❌ Error en DB:", e.message);
    res.status(500).json({ error: "Error guardando la cita" });
    return;
  }

  const fechaStr    = formatDate(fecha);
  const tipoLabel   = TIPO_LABELS[tipo] ?? tipo;
  const duracion    = TIPO_DURATION[tipo] ?? 2;
  const fechaDate   = new Date(fecha);
  const prefsHtml   = preferencias
    ? `<p style="margin:12px 0"><strong style="color:#881337">Preferencias:</strong><br>${preferencias}</p>`
    : "";
  const gcalUrl     = buildGCalUrl(
    `${tipoLabel} con ${OWNER_NAME}`,
    fechaDate,
    duracion,
    preferencias ? `Preferencias: ${preferencias}` : `Una cita de ${tipoLabel}`,
  );

  // ── Email al organizador ───────────────────────────────────────────────────
  if (OWNER_EMAIL) {
    try {
      await transporter.sendMail({
        from: process.env.SMTP_FROM ?? process.env.SMTP_USER,
        to:   OWNER_EMAIL,
        subject: `💌 ¡${nombre} aceptó tu invitación!`,
        html: baseEmailWrapper(`
          <div style="text-align:center;margin-bottom:24px">
            <div style="font-size:52px">🎉</div>
            <h1 style="color:#f43f5e;font-size:26px;margin:8px 0">
              ¡${nombre} aceptó tu invitación!
            </h1>
          </div>
          <div style="background:white;border-radius:16px;padding:20px 24px;border:1px solid #fecdd3">
            <p style="margin:0 0 12px">
              <strong style="color:#881337">Nombre:</strong><br>
              <span style="font-size:17px">${nombre}</span>
            </p>
            ${emailPersona ? `<p style="margin:12px 0"><strong style="color:#881337">Su email:</strong><br>${emailPersona}</p>` : ""}
            <p style="margin:12px 0">
              <strong style="color:#881337">Tipo de cita:</strong><br>
              <span style="font-size:17px">${tipoLabel}</span>
            </p>
            <p style="margin:12px 0">
              <strong style="color:#881337">Fecha y hora:</strong><br>
              <span style="font-size:15px;text-transform:capitalize">${fechaStr}</span>
            </p>
            ${prefsHtml}
          </div>
          ${gcalButton(gcalUrl)}
        `),
      });
      console.log(`📧 Email enviado al organizador`);
    } catch (err) {
      console.error("❌ Error enviando email al organizador:", (err as Error).message);
    }
  }

  // ── Email a la persona invitada (si proporcionó su email) ──────────────────
  if (emailPersona) {
    const gcalUrlInvitado = buildGCalUrl(
      `Cita con ${OWNER_NAME}`,
      fechaDate,
      duracion,
      preferencias ? `Preferencias: ${preferencias}` : `Una cita de ${tipoLabel} con ${OWNER_NAME}`,
    );
    try {
      await transporter.sendMail({
        from: process.env.SMTP_FROM ?? process.env.SMTP_USER,
        to:   emailPersona,
        subject: `🎉 ¡Tienes una cita confirmada con ${OWNER_NAME}!`,
        html: baseEmailWrapper(`
          <div style="text-align:center;margin-bottom:24px">
            <div style="font-size:52px">💕</div>
            <h1 style="color:#f43f5e;font-size:26px;margin:8px 0">
              ¡Hola, ${nombre}!
            </h1>
            <p style="color:#be123c;margin:0">
              Tu cita con <strong>${OWNER_NAME}</strong> está confirmada
            </p>
          </div>
          <div style="background:white;border-radius:16px;padding:20px 24px;border:1px solid #fecdd3">
            <p style="margin:0 0 12px">
              <strong style="color:#881337">Tipo de cita:</strong><br>
              <span style="font-size:17px">${tipoLabel}</span>
            </p>
            <p style="margin:12px 0">
              <strong style="color:#881337">Fecha y hora:</strong><br>
              <span style="font-size:15px;text-transform:capitalize">${fechaStr}</span>
            </p>
            ${prefsHtml}
          </div>
          ${gcalButton(gcalUrlInvitado)}
          <p style="text-align:center;color:#9f1239;margin-top:20px;font-size:14px">
            ${OWNER_NAME} te avisará con más detalles 🌹
          </p>
        `),
      });
      console.log(`📧 Confirmación enviada a ${emailPersona}`);
    } catch (err) {
      console.error("❌ Error enviando email a invitado:", (err as Error).message);
    }
  }

  res.json({ success: true });
});

const PORT = process.env.PORT ?? 3001;
app.listen(PORT, () => console.log(`🚀 API escuchando en :${PORT}`));
