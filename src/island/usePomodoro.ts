import { useCallback, useEffect, useState } from "react";

export type Phase = "focus" | "break";

export const DURATIONS: Record<Phase, number> = {
  focus: 25 * 60_000,
  break: 5 * 60_000,
};

export interface Pomodoro {
  phase: Phase;
  running: boolean;
  remainingMs: number;
  /** 0 a 1, cuánto lleva la fase actual. */
  progress: number;
  /** Se pone en true un momento al terminar una fase (para avisar en la píldora). */
  justFinished: boolean;
  toggle: () => void;
  reset: () => void;
  skip: () => void;
}

/** Temporizador Pomodoro (25 min de enfoque / 5 de descanso), como el de Bloom. */
export function usePomodoro(): Pomodoro {
  const [phase, setPhase] = useState<Phase>("focus");
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [pausedRemaining, setPausedRemaining] = useState(DURATIONS.focus);
  const [now, setNow] = useState(() => Date.now());
  const [justFinished, setJustFinished] = useState(false);

  const running = endsAt !== null;
  const remainingMs = running ? Math.max(0, endsAt - now) : pausedRemaining;

  // Cada cambio vuelve a dibujar el Island: avanzar solo cuando cambia el
  // segundo que se muestra (y no 4 veces por segundo).
  useEffect(() => {
    if (endsAt === null) return;
    let t = 0;
    const tick = () => {
      const current = Date.now();
      setNow(current);
      const left = endsAt - current;
      if (left > 0) t = window.setTimeout(tick, (left % 1000 || 1000) + 5);
    };
    tick();
    return () => window.clearTimeout(t);
  }, [endsAt]);

  // Fin de fase: pasar a la siguiente y avisar durante unos segundos.
  useEffect(() => {
    if (!running || remainingMs > 0) return;
    const next: Phase = phase === "focus" ? "break" : "focus";
    setPhase(next);
    setEndsAt(null);
    setPausedRemaining(DURATIONS[next]);
    setJustFinished(true);
  }, [running, remainingMs, phase]);

  useEffect(() => {
    if (!justFinished) return;
    const t = window.setTimeout(() => setJustFinished(false), 8000);
    return () => window.clearTimeout(t);
  }, [justFinished]);

  const toggle = useCallback(() => {
    if (endsAt !== null) {
      setPausedRemaining(Math.max(0, endsAt - Date.now()));
      setEndsAt(null);
    } else {
      setNow(Date.now());
      setEndsAt(Date.now() + pausedRemaining);
      setJustFinished(false);
    }
  }, [endsAt, pausedRemaining]);

  const reset = useCallback(() => {
    setEndsAt(null);
    setPausedRemaining(DURATIONS[phase]);
  }, [phase]);

  const skip = useCallback(() => {
    const next: Phase = phase === "focus" ? "break" : "focus";
    setPhase(next);
    setEndsAt(null);
    setPausedRemaining(DURATIONS[next]);
  }, [phase]);

  return {
    phase,
    running,
    remainingMs,
    progress: 1 - remainingMs / DURATIONS[phase],
    justFinished,
    toggle,
    reset,
    skip,
  };
}

export function formatClock(ms: number) {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
