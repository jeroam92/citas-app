import { Hono } from "npm:hono";
import { cors } from "npm:hono/cors";
import { logger } from "npm:hono/logger";
import * as kv from "./kv_store.tsx";

const app = new Hono();

app.use("*", logger(console.log));
app.use(
  "/*",
  cors({
    origin: "*",
    allowHeaders: ["Content-Type", "Authorization"],
    allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    exposeHeaders: ["Content-Length"],
    maxAge: 600,
  })
);

app.get("/make-server-a0fb8764/health", (c) => {
  return c.json({ status: "ok" });
});

app.post("/make-server-a0fb8764/cita", async (c) => {
  const body = await c.req.json();
  const { tipo, preferencias, fecha, acceptedAt } = body;

  const key = `cita_${Date.now()}`;
  await kv.set(key, { tipo, preferencias, fecha, acceptedAt, key });

  const resendKey = Deno.env.get("RESEND_API_KEY");
  const ownerEmail = Deno.env.get("OWNER_EMAIL");

  if (resendKey && ownerEmail) {
    const tipoLabels: Record<string, string> = {
      cine: "Cine 🎬",
      cafe: "Café ☕",
      comida: "Comida 🍽️",
      cena: "Cena 🌙",
      ruta: "Ruta 🥾",
    };

    const fechaFormateada = new Date(fecha).toLocaleString("es-ES", {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Europe/Madrid",
    });

    const prefsHtml = preferencias
      ? `<p style="margin:12px 0"><strong style="color:#881337">Preferencias:</strong><br>${preferencias}</p>`
      : "";

    await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: "CitaApp <onboarding@resend.dev>",
        to: [ownerEmail],
        subject: "💌 ¡Tu invitación fue aceptada!",
        html: `
          <div style="font-family:'Segoe UI',sans-serif;max-width:520px;margin:0 auto;padding:32px 24px;background:#fff5f6;border-radius:24px">
            <div style="text-align:center;margin-bottom:24px">
              <div style="font-size:56px">🎉</div>
              <h1 style="color:#f43f5e;font-size:28px;margin:8px 0">¡Tu invitación fue aceptada!</h1>
              <p style="color:#be123c;margin:0">Alguien quiere salir contigo 💕</p>
            </div>
            <div style="background:white;border-radius:16px;padding:20px 24px;border:1px solid #fecdd3">
              <p style="margin:0 0 12px"><strong style="color:#881337">Tipo de cita:</strong><br>
                <span style="font-size:18px">${tipoLabels[tipo] ?? tipo}</span>
              </p>
              <p style="margin:12px 0"><strong style="color:#881337">Fecha y hora:</strong><br>
                <span style="font-size:16px;text-transform:capitalize">${fechaFormateada}</span>
              </p>
              ${prefsHtml}
            </div>
            <p style="text-align:center;color:#fb7185;margin-top:24px;font-size:14px">
              ¡Prepárate para una cita increíble! 🌹
            </p>
          </div>
        `,
      }),
    });
  }

  return c.json({ success: true });
});

Deno.serve(app.fetch);
