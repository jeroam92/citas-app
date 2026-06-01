import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { ArrowLeft, Shield } from "lucide-react";

interface OwnerInfo {
  ownerName: string;
  ownerEmail: string;
}

interface Props {
  onBack: () => void;
}

export function PrivacyPolicy({ onBack }: Props) {
  const [info, setInfo] = useState<OwnerInfo | null>(null);

  useEffect(() => {
    fetch("/api/info")
      .then((r) => r.json())
      .then(setInfo)
      .catch(() =>
        setInfo({ ownerName: "—", ownerEmail: "—" })
      );
  }, []);

  const name  = info?.ownerName  ?? "…";
  const email = info?.ownerEmail ?? "…";

  return (
    <motion.div
      initial={{ opacity: 0, y: 30 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: "easeOut" }}
      className="w-full max-w-lg mx-auto"
    >
      <div className="bg-white/85 backdrop-blur-md rounded-3xl shadow-2xl shadow-rose-200/60 border border-rose-100 overflow-hidden">
        {/* Header */}
        <div className="bg-gradient-to-r from-rose-400 to-pink-500 px-7 py-6 text-white">
          <div className="flex items-center gap-3">
            <Shield size={22} />
            <h1 className="font-display text-2xl italic">Política de gestión de datos</h1>
          </div>
        </div>

        {/* Body */}
        <div className="px-7 py-6 space-y-6 text-rose-900">

          <section>
            <h2 className="font-bold text-rose-700 mb-1 text-sm uppercase tracking-wide">
              Responsable del tratamiento
            </h2>
            <p className="text-base">{name}</p>
            <p className="text-sm text-rose-400 mt-0.5">
              Contacto:{" "}
              <a href={`mailto:${email}`} className="underline hover:text-rose-600 transition-colors">
                {email}
              </a>
            </p>
          </section>

          <section>
            <h2 className="font-bold text-rose-700 mb-2 text-sm uppercase tracking-wide">
              Finalidad
            </h2>
            <p className="text-sm leading-relaxed text-rose-800">
              Solo usaremos tu nombre y correo electrónico para gestionar, confirmar y enviarte
              información sobre tu cita. No usaremos tus datos para enviar publicidad ni boletines
              informativos (newsletters).
            </p>
          </section>

          <section>
            <h2 className="font-bold text-rose-700 mb-2 text-sm uppercase tracking-wide">
              Privacidad y Cookies
            </h2>
            <p className="text-sm leading-relaxed text-rose-800">
              Esta web no utiliza cookies de rastreo ni almacena datos de tu navegación. Tu
              privacidad está totalmente garantizada.
            </p>
          </section>

          <section>
            <h2 className="font-bold text-rose-700 mb-2 text-sm uppercase tracking-wide">
              Tus Derechos
            </h2>
            <p className="text-sm leading-relaxed text-rose-800">
              Puedes pedirnos que borremos o modifiquemos tus datos en cualquier momento enviando
              un correo a{" "}
              <a href={`mailto:${email}`} className="underline hover:text-rose-600 transition-colors">
                {email}
              </a>
              .
            </p>
          </section>

        </div>

        {/* Footer */}
        <div className="px-7 pb-7">
          <button
            onClick={onBack}
            className="w-full flex items-center justify-center gap-2 bg-gradient-to-r from-rose-400 to-pink-500 text-white py-4 rounded-full font-bold text-base shadow-lg hover:scale-[1.02] hover:shadow-rose-300 transition-all duration-200"
          >
            <ArrowLeft size={17} />
            Volver
          </button>
        </div>
      </div>
    </motion.div>
  );
}
