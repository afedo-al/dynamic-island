import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import type { Activity, SystemStats } from "../shared/types";

const roll = { type: "spring", stiffness: 520, damping: 32 } as const;

/** Texto cuyos caracteres ruedan hacia arriba al cambiar (reloj tipo odómetro). */
export function RollingText({ text, className = "" }: { text: string; className?: string }) {
  return (
    <span className={`roll ${className}`} role="img" aria-label={text}>
      {text.split("").map((ch, i) => (
        <span key={i} className="roll-char" aria-hidden="true">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span
              key={ch}
              initial={{ y: "100%", opacity: 0 }}
              animate={{ y: "0%", opacity: 1 }}
              exit={{ y: "-100%", opacity: 0 }}
              transition={roll}
            >
              {ch === " " ? " " : ch}
            </motion.span>
          </AnimatePresence>
        </span>
      ))}
    </span>
  );
}

export interface Pulse {
  n: number;
  color: string;
}

/** Cada vez que aparece una actividad nueva devuelve un "pulso" (rebote + destello). */
export function useArrivalPulse(activities: Activity[]): Pulse | null {
  const seen = useRef<Set<string> | null>(null);
  const [pulse, setPulse] = useState<Pulse | null>(null);

  useEffect(() => {
    const ids = new Set(activities.map((a) => a.id));
    // La primera vez solo se recuerda lo que ya había, sin animar.
    if (seen.current === null) {
      seen.current = ids;
      return;
    }
    const fresh = activities.find((a) => !seen.current!.has(a.id));
    seen.current = ids;
    if (!fresh) return;
    setPulse((p) => ({ n: (p?.n ?? 0) + 1, color: fresh.accent ?? "#ffffff" }));
    const t = window.setTimeout(() => setPulse(null), 900);
    return () => window.clearTimeout(t);
  }, [activities]);

  return pulse;
}

/** true durante unos segundos justo después de conectar el cargador. */
export function useChargingFlash(system: SystemStats | null): boolean {
  const prev = useRef<boolean | null>(null);
  const [flash, setFlash] = useState(false);
  const charging = system?.battery?.charging ?? null;

  useEffect(() => {
    if (charging === null) return;
    const was = prev.current;
    prev.current = charging;
    if (was === false && charging) {
      setFlash(true);
      const t = window.setTimeout(() => setFlash(false), 3200);
      return () => window.clearTimeout(t);
    }
    if (!charging) setFlash(false);
  }, [charging]);

  return flash;
}

const CONFETTI = ["#f97316", "#facc15", "#34d399", "#22d3ee", "#a78bfa", "#f472b6"];

/** Ráfaga de confeti que sale del icono (fin de un Pomodoro). */
export function Burst() {
  const [pieces] = useState(() =>
    Array.from({ length: 16 }, (_, i) => {
      const angle = (i / 16) * Math.PI * 2 + Math.random() * 0.4;
      const dist = 26 + Math.random() * 34;
      return {
        x: Math.cos(angle) * dist,
        y: Math.sin(angle) * dist * 0.6,
        rotate: Math.random() * 360,
        color: CONFETTI[i % CONFETTI.length],
        delay: Math.random() * 0.08,
      };
    }),
  );
  return (
    <span className="burst" aria-hidden="true">
      {pieces.map((p, i) => (
        <motion.span
          key={i}
          style={{ background: p.color }}
          initial={{ x: 0, y: 0, opacity: 1, scale: 0.4, rotate: 0 }}
          animate={{ x: p.x, y: p.y, opacity: 0, scale: 1, rotate: p.rotate }}
          transition={{ duration: 1.1, delay: p.delay, ease: [0.15, 0.7, 0.3, 1] }}
        />
      ))}
    </span>
  );
}
