import { useState, useRef, useCallback, useEffect } from "react";
import { motion } from "motion/react";
import {
  format,
  addMonths,
  subMonths,
  getDaysInMonth,
  startOfMonth,
  getDay,
  isSameDay,
  isBefore,
  startOfDay,
} from "date-fns";
import { es } from "date-fns/locale";
import { ChevronLeft, ChevronRight, Send, Heart, Mail, Check } from "lucide-react";
import { PrivacyPolicy } from "./components/PrivacyPolicy";

type Step = "name" | "invitation" | "choice" | "details" | "calendar" | "confirmed";

const DATE_TYPES = [
  { id: "cine",   label: "Cine",   icon: "🎬", desc: "Una peli juntos" },
  { id: "cafe",   label: "Café",   icon: "☕", desc: "Charla y café tranquilo" },
  { id: "comida", label: "Comida", icon: "🍽️", desc: "Un buen almuerzo" },
  { id: "cena",   label: "Cena",   icon: "🌙", desc: "Cena romántica" },
  { id: "ruta",   label: "Ruta",   icon: "🥾", desc: "Paseo por la naturaleza" },
];

const MINUTES = [0, 15, 30, 45];

// Duración en horas de cada tipo (debe coincidir con el servidor)
const TIPO_DURATION: Record<string, number> = {
  cine: 4, cafe: 2, comida: 3, cena: 3, ruta: 7,
};

// ── Disponibilidad por tipo ───────────────────────────────────────────────────
const FINDE = new Set([0, 6]);
const TODOS = new Set([0, 1, 2, 3, 4, 5, 6]);

const range = (from: number, to: number) =>
  Array.from({ length: to - from }, (_, i) => from + i);

type Avail = {
  allowedWeekdays: Set<number>;
  getHours: (weekday: number) => number[];
};

const AVAIL: Record<string, Avail> = {
  cine:   { allowedWeekdays: TODOS, getHours: ()   => range(19, 23) },
  cafe:   { allowedWeekdays: TODOS, getHours: (wd) => FINDE.has(wd) ? range(10, 21) : range(18, 21) },
  comida: { allowedWeekdays: FINDE, getHours: ()   => range(12, 17) },
  cena:   { allowedWeekdays: TODOS, getHours: ()   => range(19, 24) },
  ruta:   { allowedWeekdays: FINDE, getHours: ()   => range(7, 12) },
};

function isDayAllowed(date: Date, tipo: string): boolean {
  return AVAIL[tipo]?.allowedWeekdays.has(date.getDay()) ?? true;
}

function getAvailableHours(date: Date | null, tipo: string): number[] {
  if (!date || !AVAIL[tipo]) return range(0, 24);
  return AVAIL[tipo].getHours(date.getDay());
}

// ── Lógica de solapamiento con Google Calendar ────────────────────────────────
interface BusySlot { start: Date; end: Date }

function isHourBusy(date: Date, hour: number, tipo: string, busySlots: BusySlot[]): boolean {
  if (!busySlots.length) return false;
  const duration = TIPO_DURATION[tipo] ?? 2;
  const slotStart = new Date(date);
  slotStart.setHours(hour, 0, 0, 0);
  const slotEnd = new Date(slotStart.getTime() + duration * 3_600_000);
  return busySlots.some((b) => slotStart < b.end && slotEnd > b.start);
}

function isDayFullyBusy(date: Date, tipo: string, busySlots: BusySlot[]): boolean {
  if (!busySlots.length) return false;
  const hours = getAvailableHours(date, tipo);
  return hours.length > 0 && hours.every((h) => isHourBusy(date, h, tipo, busySlots));
}

// ─────────────────────────────────────────────────────────────────────────────

type FloatingHeart = { id: number; x: number; delay: number; size: number; duration: number };

export default function App() {
  const [step, setStep]                     = useState<Step>("name");
  const [nombre, setNombre]                 = useState("");
  const [emailPersona, setEmailPersona]     = useState("");
  const [selectedType, setSelectedType]     = useState("");
  const [preferences, setPreferences]       = useState("");
  const [selectedDate, setSelectedDate]     = useState<Date | null>(null);
  const [selectedHour, setSelectedHour]     = useState(19);
  const [selectedMinute, setSelectedMinute] = useState(0);
  const [noPos, setNoPos]                   = useState({ x: 0, y: 0 });
  const [currentMonth, setCurrentMonth]     = useState(new Date());
  const [submitting, setSubmitting]         = useState(false);
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [showPrivacy, setShowPrivacy]       = useState(false);
  const [floatingHearts, setFloatingHearts] = useState<FloatingHeart[]>([]);
  const [busySlots, setBusySlots]           = useState<BusySlot[]>([]);

  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setFloatingHearts(
      Array.from({ length: 14 }, (_, i) => ({
        id: i,
        x: Math.random() * 100,
        delay: Math.random() * 6,
        size: Math.random() * 18 + 8,
        duration: Math.random() * 8 + 7,
      }))
    );
  }, []);

  // Cargar slots ocupados al entrar al paso de calendario
  useEffect(() => {
    if (step !== "calendar") return;
    const from = startOfDay(new Date());
    const to   = addMonths(from, 4);
    fetch(`/api/busy-slots?from=${from.toISOString()}&to=${to.toISOString()}`)
      .then((r) => r.json())
      .then((data: { slots: { start: string; end: string }[] }) => {
        setBusySlots(data.slots.map((s) => ({ start: new Date(s.start), end: new Date(s.end) })));
      })
      .catch(() => setBusySlots([]));
  }, [step]);

  // Reset date and hour when type changes
  useEffect(() => {
    if (!selectedType) return;
    if (selectedDate && !isDayAllowed(selectedDate, selectedType)) {
      setSelectedDate(null);
    }
    const hours = getAvailableHours(selectedDate, selectedType);
    if (!hours.includes(selectedHour)) setSelectedHour(hours[0]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedType]);

  // Reset hour when date changes
  useEffect(() => {
    if (!selectedDate || !selectedType) return;
    const hours = getAvailableHours(selectedDate, selectedType);
    const freeHours = hours.filter((h) => !isHourBusy(selectedDate, h, selectedType, busySlots));
    const preferred = freeHours.length > 0 ? freeHours[0] : hours[0];
    if (!hours.includes(selectedHour)) setSelectedHour(preferred);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedDate]);

  const availableHours = getAvailableHours(selectedDate, selectedType);

  const handleNoHover = useCallback(() => {
    if (!containerRef.current) return;
    const bounds = containerRef.current.getBoundingClientRect();
    setNoPos({
      x: (Math.random() - 0.5) * (bounds.width - 180),
      y: (Math.random() - 0.5) * (bounds.height - 110),
    });
  }, []);

  const daysInMonth = getDaysInMonth(currentMonth);
  const firstDay    = (getDay(startOfMonth(currentMonth)) + 6) % 7;
  const today       = startOfDay(new Date());

  const handleSubmit = async () => {
    if (!selectedDate) return;
    setSubmitting(true);
    const dateWithTime = new Date(selectedDate);
    dateWithTime.setHours(selectedHour, selectedMinute, 0, 0);
    try {
      await fetch("/api/cita", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nombre,
          emailPersona: emailPersona.trim() || null,
          tipo: selectedType,
          preferencias: preferences,
          fecha: dateWithTime.toISOString(),
          acceptedAt: new Date().toISOString(),
        }),
      });
    } catch {
      // seguimos aunque falle la red
    } finally {
      setSubmitting(false);
      setStep("confirmed");
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-rose-50 via-pink-50 to-fuchsia-50 flex flex-col items-center justify-center p-4 overflow-hidden relative">
      <style>{`
        @keyframes floatUp {
          0%   { transform: translateY(0) scale(1);    opacity: 0.35; }
          80%  { opacity: 0.2; }
          100% { transform: translateY(-110vh) scale(0.4); opacity: 0; }
        }
        .font-display { font-family: var(--font-display); }
      `}</style>

      {/* ── PRIVACY POLICY PAGE ── */}
      {showPrivacy && (
        <div className="w-full max-w-lg my-8 z-10 relative">
          <PrivacyPolicy onBack={() => setShowPrivacy(false)} />
        </div>
      )}

      {/* ── MAIN FLOW ── */}
      {!showPrivacy && (
        <>
      {floatingHearts.map((h) => (
        <span
          key={h.id}
          className="absolute pointer-events-none select-none text-rose-300"
          style={{
            left: `${h.x}%`,
            bottom: "-30px",
            fontSize: `${h.size}px`,
            animation: `floatUp ${h.duration}s ${h.delay}s infinite linear`,
          }}
        >
          ♥
        </span>
      ))}

      {/* ── STEP: NAME ── */}
      {step === "name" && (
        <motion.div
          initial={{ opacity: 0, scale: 0.85, y: 24 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.55, ease: "easeOut" }}
          className="bg-white/85 backdrop-blur-md rounded-3xl shadow-2xl shadow-rose-200/60 p-10 max-w-sm w-full text-center border border-rose-100"
        >
          <div className="text-5xl mb-5">✨</div>
          <h1 className="font-display text-3xl text-rose-900 mb-2 italic leading-tight">
            Antes de empezar...
          </h1>
          <p className="text-rose-400 mb-7 text-sm">¿Cómo te llamas?</p>
          <input
            type="text"
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && nombre.trim() && setStep("invitation")}
            placeholder="Tu nombre"
            autoFocus
            className="w-full px-5 py-3.5 rounded-2xl border-2 border-rose-100 focus:border-rose-300 focus:outline-none bg-white/80 text-rose-900 placeholder:text-rose-200 text-center text-lg font-semibold mb-6"
          />
          <button
            disabled={!nombre.trim()}
            onClick={() => setStep("invitation")}
            className="w-full bg-gradient-to-r from-rose-400 to-pink-500 text-white py-4 rounded-full font-bold text-base shadow-lg disabled:opacity-40 disabled:cursor-not-allowed hover:scale-[1.02] hover:shadow-rose-300 transition-all duration-200"
          >
            Continuar →
          </button>
        </motion.div>
      )}

      {/* ── STEP: INVITATION ── */}
      {step === "invitation" && (
        <motion.div
          initial={{ opacity: 0, scale: 0.85, y: 24 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.65, ease: "easeOut" }}
          className="bg-white/85 backdrop-blur-md rounded-3xl shadow-2xl shadow-rose-200/60 p-10 md:p-14 max-w-sm w-full text-center border border-rose-100"
        >
          <motion.div
            animate={{ scale: [1, 1.12, 1] }}
            transition={{ duration: 1.6, repeat: Infinity, ease: "easeInOut" }}
            className="text-6xl mb-6 inline-block"
          >
            💌
          </motion.div>
          <h1 className="font-display text-4xl text-rose-900 mb-2 leading-tight italic">
            Hola, {nombre}
          </h1>
          <p className="text-rose-400 mb-2 text-base">Tienes una carta especial...</p>
          <p className="text-rose-300 mb-9 text-sm">Alguien tiene algo importante que preguntarte</p>
          <button
            onClick={() => setStep("choice")}
            className="bg-gradient-to-r from-rose-400 to-pink-500 text-white px-10 py-4 rounded-full text-base font-bold shadow-lg shadow-rose-200 hover:shadow-rose-300 hover:scale-105 transition-all duration-200"
          >
            Abrir carta ✨
          </button>
        </motion.div>
      )}

      {/* ── STEP: CHOICE ── */}
      {step === "choice" && (
        <motion.div
          ref={containerRef}
          initial={{ opacity: 0, scale: 0.85 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.5 }}
          className="bg-white/85 backdrop-blur-md rounded-3xl shadow-2xl shadow-rose-200/60 p-10 md:p-14 max-w-sm w-full text-center border border-rose-100 relative"
          style={{ minHeight: "360px" }}
        >
          <motion.div
            animate={{ y: [0, -6, 0] }}
            transition={{ duration: 2, repeat: Infinity, ease: "easeInOut" }}
            className="text-5xl mb-6"
          >
            💕
          </motion.div>
          <h1 className="font-display text-3xl md:text-4xl text-rose-900 mb-3 leading-tight italic">
            {nombre}, ¿quieres salir conmigo?
          </h1>
          <p className="text-rose-400 mb-10 text-sm">Prometido: lo pasaremos genial 🌟</p>
          <div className="flex items-center justify-center gap-8 relative">
            <button
              onClick={() => setStep("details")}
              className="bg-gradient-to-r from-rose-400 to-pink-500 text-white px-10 py-4 rounded-full text-xl font-bold shadow-lg shadow-rose-200 hover:scale-110 hover:shadow-rose-300 transition-all duration-200 z-10 relative"
            >
              ¡Sí! 💗
            </button>
            <motion.button
              animate={{ x: noPos.x, y: noPos.y }}
              transition={{ type: "spring", stiffness: 280, damping: 18 }}
              onMouseEnter={handleNoHover}
              onTouchStart={handleNoHover}
              className="bg-gray-100 text-gray-400 px-8 py-4 rounded-full text-lg font-semibold cursor-default select-none z-10 relative"
            >
              No...
            </motion.button>
          </div>
        </motion.div>
      )}

      {/* ── STEP: DETAILS ── */}
      {step === "details" && (
        <motion.div
          initial={{ opacity: 0, x: 60 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.4, ease: "easeOut" }}
          className="bg-white/85 backdrop-blur-md rounded-3xl shadow-2xl shadow-rose-200/60 p-7 max-w-md w-full border border-rose-100"
        >
          <div className="text-center mb-6">
            <div className="text-4xl mb-3">🌹</div>
            <h2 className="font-display text-3xl text-rose-900 italic">¿Qué tipo de cita?</h2>
            <p className="text-rose-400 mt-1 text-sm">Elige la que más te apetezca, {nombre}</p>
          </div>

          <div className="flex flex-col gap-2.5 mb-6">
            {DATE_TYPES.map((type) => (
              <button
                key={type.id}
                onClick={() => setSelectedType(type.id)}
                className={`flex items-center gap-4 p-4 rounded-2xl border-2 transition-all duration-200 text-left ${
                  selectedType === type.id
                    ? "border-rose-400 bg-rose-50 shadow-md shadow-rose-100"
                    : "border-rose-100 hover:border-rose-200 hover:bg-rose-50/40 bg-white/50"
                }`}
              >
                <span className="text-3xl leading-none">{type.icon}</span>
                <div className="flex-1">
                  <div className="font-bold text-rose-900">{type.label}</div>
                  <div className="text-xs text-rose-400">{type.desc}</div>
                </div>
                {selectedType === type.id && (
                  <Heart size={18} className="text-rose-400 fill-rose-400 flex-shrink-0" />
                )}
              </button>
            ))}
          </div>

          <div className="mb-5">
            <label className="block text-rose-700 font-semibold mb-2 text-sm">
              ¿Alguna preferencia o petición especial? 💭
            </label>
            <textarea
              value={preferences}
              onChange={(e) => setPreferences(e.target.value)}
              placeholder="Ej: Me gusta el sushi, prefiero una peli de terror, quiero pasear por el parque..."
              className="w-full p-3.5 rounded-2xl border-2 border-rose-100 focus:border-rose-300 focus:outline-none bg-white/80 resize-none text-rose-900 placeholder:text-rose-200 h-24 text-sm"
            />
          </div>

          {/* Email opcional */}
          <div className="mb-6">
            <label className="block text-rose-700 font-semibold mb-1 text-sm">
              <span className="flex items-center gap-1.5">
                <Mail size={14} className="text-rose-400" />
                Tu correo electrónico
                <span className="text-rose-300 font-normal">(opcional)</span>
              </span>
            </label>
            <p className="text-rose-300 text-xs mb-2">
              Te enviaremos una confirmación con los detalles de la cita
            </p>
            <input
              type="email"
              value={emailPersona}
              onChange={(e) => setEmailPersona(e.target.value)}
              placeholder="tu@email.com"
              className="w-full px-4 py-3 rounded-2xl border-2 border-rose-100 focus:border-rose-300 focus:outline-none bg-white/80 text-rose-900 placeholder:text-rose-200 text-sm"
            />
          </div>

          {/* Privacy checkbox */}
          <div className="mb-5">
            <button
              type="button"
              onClick={() => setPrivacyAccepted((v) => !v)}
              className="flex items-start gap-3 w-full text-left group"
            >
              <div
                className={`mt-0.5 flex-shrink-0 w-5 h-5 rounded-md border-2 flex items-center justify-center transition-all duration-150 ${
                  privacyAccepted
                    ? "bg-rose-400 border-rose-400"
                    : "border-rose-200 group-hover:border-rose-300 bg-white"
                }`}
              >
                {privacyAccepted && <Check size={12} className="text-white" strokeWidth={3} />}
              </div>
              <span className="text-sm text-rose-700 leading-snug">
                Acepto la{" "}
                <span
                  role="link"
                  onClick={(e) => { e.stopPropagation(); setShowPrivacy(true); }}
                  className="underline underline-offset-2 text-rose-500 hover:text-rose-600 cursor-pointer transition-colors"
                >
                  política de gestión de datos
                </span>
                {" "}para mi cita
              </span>
            </button>
          </div>

          <button
            disabled={!selectedType || !privacyAccepted}
            onClick={() => setStep("calendar")}
            className="w-full bg-gradient-to-r from-rose-400 to-pink-500 text-white py-4 rounded-full font-bold text-base shadow-lg disabled:opacity-40 disabled:cursor-not-allowed hover:scale-[1.02] hover:shadow-rose-300 transition-all duration-200"
          >
            Elegir fecha y hora →
          </button>
        </motion.div>
      )}

      {/* ── STEP: CALENDAR ── */}
      {step === "calendar" && (
        <motion.div
          initial={{ opacity: 0, x: 60 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.4, ease: "easeOut" }}
          className="bg-white/85 backdrop-blur-md rounded-3xl shadow-2xl shadow-rose-200/60 p-6 max-w-sm w-full border border-rose-100"
        >
          <div className="text-center mb-4">
            <div className="text-4xl mb-1">📅</div>
            <h2 className="font-display text-3xl text-rose-900 italic">¿Cuándo nos vemos?</h2>
            <p className="text-rose-300 text-xs mt-1">
              {selectedType === "cine"   && "Cualquier día · 19h–22h"}
              {selectedType === "cafe"   && "L–V 18h–20h · Fds 10h–20h"}
              {selectedType === "comida" && "Solo fines de semana · 12h–16h"}
              {selectedType === "cena"   && "Cualquier día · 19h–23h"}
              {selectedType === "ruta"   && "Solo fines de semana · 7h–11h"}
            </p>
          </div>

          <div className="flex items-center justify-between mb-4">
            <button
              onClick={() => setCurrentMonth(subMonths(currentMonth, 1))}
              className="p-2 rounded-full hover:bg-rose-100 text-rose-400 transition-colors"
            >
              <ChevronLeft size={20} />
            </button>
            <span className="font-bold text-rose-900 capitalize text-sm">
              {format(currentMonth, "MMMM yyyy", { locale: es })}
            </span>
            <button
              onClick={() => setCurrentMonth(addMonths(currentMonth, 1))}
              className="p-2 rounded-full hover:bg-rose-100 text-rose-400 transition-colors"
            >
              <ChevronRight size={20} />
            </button>
          </div>

          <div className="grid grid-cols-7 mb-1">
            {["Lu", "Ma", "Mi", "Ju", "Vi", "Sá", "Do"].map((d) => (
              <div key={d} className="text-center text-xs font-bold text-rose-300 py-1">{d}</div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-0.5 mb-5">
            {Array.from({ length: firstDay }).map((_, i) => <div key={`e-${i}`} />)}
            {Array.from({ length: daysInMonth }, (_, i) => {
              const dayDate    = new Date(currentMonth.getFullYear(), currentMonth.getMonth(), i + 1);
              const isPast     = isBefore(dayDate, today);
              const notAllowed = !isDayAllowed(dayDate, selectedType);
              const gcalBusy   = isDayFullyBusy(dayDate, selectedType, busySlots);
              const disabled   = isPast || notAllowed || gcalBusy;
              const isSelected = selectedDate ? isSameDay(dayDate, selectedDate) : false;
              const isToday    = isSameDay(dayDate, today);
              return (
                <button
                  key={i}
                  disabled={disabled}
                  onClick={() => setSelectedDate(dayDate)}
                  title={gcalBusy ? "Ocupado ese día" : undefined}
                  className={`aspect-square rounded-full text-sm font-semibold transition-all duration-150 ${
                    isSelected
                      ? "bg-gradient-to-br from-rose-400 to-pink-500 text-white shadow-md shadow-rose-200"
                      : isToday && !disabled
                      ? "bg-rose-100 text-rose-600 font-bold"
                      : gcalBusy
                      ? "text-rose-200 cursor-not-allowed line-through"
                      : disabled
                      ? "text-rose-100 cursor-not-allowed"
                      : "text-rose-800 hover:bg-rose-100"
                  }`}
                >
                  {i + 1}
                </button>
              );
            })}
          </div>

          <div className="border-t border-rose-100 pt-4 mb-5">
            <p className="text-rose-700 font-semibold mb-3 text-center text-sm">¿A qué hora? ⏰</p>
            <div className="flex items-center justify-center gap-3">
              <select
                value={selectedHour}
                onChange={(e) => setSelectedHour(Number(e.target.value))}
                className="px-3 py-2.5 rounded-xl border-2 border-rose-100 bg-white text-rose-900 focus:border-rose-300 focus:outline-none text-lg font-bold"
              >
                {availableHours.map((h) => {
                  const busy = selectedDate ? isHourBusy(selectedDate, h, selectedType, busySlots) : false;
                  return (
                    <option key={h} value={h} disabled={busy}>
                      {String(h).padStart(2, "0")}{busy ? " (ocupado)" : ""}
                    </option>
                  );
                })}
              </select>
              <span className="text-rose-400 text-2xl font-bold">:</span>
              <select
                value={selectedMinute}
                onChange={(e) => setSelectedMinute(Number(e.target.value))}
                className="px-3 py-2.5 rounded-xl border-2 border-rose-100 bg-white text-rose-900 focus:border-rose-300 focus:outline-none text-lg font-bold"
              >
                {MINUTES.map((m) => (
                  <option key={m} value={m}>{String(m).padStart(2, "0")}</option>
                ))}
              </select>
            </div>
            {selectedDate && (
              <p className="text-center text-rose-400 text-xs mt-3 capitalize">
                {format(selectedDate, "EEEE, d 'de' MMMM", { locale: es })} a las{" "}
                {String(selectedHour).padStart(2, "0")}:{String(selectedMinute).padStart(2, "0")}h
              </p>
            )}
          </div>

          <button
            disabled={!selectedDate || submitting}
            onClick={handleSubmit}
            className="w-full bg-gradient-to-r from-rose-400 to-pink-500 text-white py-4 rounded-full font-bold text-base shadow-lg disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2 hover:scale-[1.02] hover:shadow-rose-300 transition-all duration-200"
          >
            {submitting ? "Enviando..." : <><Send size={16} /> Confirmar cita</>}
          </button>
        </motion.div>
      )}

      {/* ── STEP: CONFIRMED ── */}
      {step === "confirmed" && (
        <motion.div
          initial={{ opacity: 0, scale: 0.5 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.6, type: "spring", bounce: 0.45 }}
          className="bg-white/85 backdrop-blur-md rounded-3xl shadow-2xl shadow-rose-200/60 p-10 md:p-14 max-w-sm w-full text-center border border-rose-100"
        >
          <motion.div
            animate={{ rotate: [0, -10, 10, -10, 10, 0] }}
            transition={{ duration: 0.9, delay: 0.5 }}
            className="text-7xl mb-6 inline-block"
          >
            🎉
          </motion.div>
          <h2 className="font-display text-4xl text-rose-900 mb-3 italic">
            ¡Perfecto, {nombre}!
          </h2>
          <p className="text-rose-500 text-base mb-2">La cita está confirmada. ¡Estoy muy emocionado/a!</p>
          {emailPersona && (
            <p className="text-rose-300 text-sm mb-1">
              Te hemos enviado un recordatorio a <span className="text-rose-400">{emailPersona}</span>
            </p>
          )}
          <p className="text-rose-300 text-sm">Te avisaré con los detalles pronto 💌</p>
          <div className="mt-8 flex justify-center gap-2 text-3xl">
            {["💕", "✨", "🌹", "💫", "💖"].map((emoji, i) => (
              <motion.span
                key={i}
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.8 + i * 0.12, type: "spring" }}
              >
                {emoji}
              </motion.span>
            ))}
          </div>
        </motion.div>
      )}

      {/* ── FOOTER ── */}
      <div className="mt-6 z-10 relative">
        <button
          onClick={() => setShowPrivacy(true)}
          className="text-rose-300 hover:text-rose-400 text-xs underline underline-offset-2 transition-colors"
        >
          Política de gestión de datos
        </button>
      </div>
        </>
      )}

      {/* Footer also visible on privacy page */}
      {showPrivacy && (
        <div className="mt-4 z-10 relative">
          <button
            onClick={() => setShowPrivacy(false)}
            className="text-rose-300 hover:text-rose-400 text-xs underline underline-offset-2 transition-colors"
          >
            ← Volver a la invitación
          </button>
        </div>
      )}
    </div>
  );
}
