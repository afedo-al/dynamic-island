import { useMemo, useState } from "react";
import { motion } from "motion/react";
import { DURATIONS, formatClock, type Pomodoro } from "../usePomodoro";

const WEEKDAYS = ["L", "M", "X", "J", "V", "S", "D"];
const spring = { type: "spring", stiffness: 380, damping: 32 } as const;

/** Días a mostrar (6 semanas, empezando en lunes). */
function monthGrid(year: number, month: number) {
  const first = new Date(year, month, 1);
  const offset = (first.getDay() + 6) % 7; // lunes = 0
  return Array.from({ length: 42 }, (_, i) => new Date(year, month, 1 - offset + i));
}

export function CalendarPanel({ pomodoro }: { pomodoro: Pomodoro }) {
  const today = new Date();
  const [view, setView] = useState({ y: today.getFullYear(), m: today.getMonth() });
  const days = useMemo(() => monthGrid(view.y, view.m), [view]);
  const shift = (d: number) =>
    setView(({ y, m }) => {
      const date = new Date(y, m + d, 1);
      return { y: date.getFullYear(), m: date.getMonth() };
    });
  const title = new Date(view.y, view.m, 1).toLocaleDateString("es", { month: "long", year: "numeric" });

  return (
    <div className="calendar-panel">
      <section className="calendar">
        <header>
          <span className="month">{title}</span>
          <div className="nav">
            <button type="button" aria-label="Mes anterior" onClick={() => shift(-1)}>
              ‹
            </button>
            <button type="button" aria-label="Mes siguiente" onClick={() => shift(1)}>
              ›
            </button>
          </div>
        </header>
        <div className="grid">
          {WEEKDAYS.map((d) => (
            <span key={d} className="weekday">
              {d}
            </span>
          ))}
          {days.map((d) => {
            const isToday = d.toDateString() === today.toDateString();
            const outside = d.getMonth() !== view.m;
            const weekend = d.getDay() === 0 || d.getDay() === 6;
            return (
              <span
                key={d.toISOString()}
                className={["day", isToday && "today", outside && "outside", weekend && "weekend"]
                  .filter(Boolean)
                  .join(" ")}
              >
                {d.getDate()}
              </span>
            );
          })}
        </div>
      </section>

      <section className={`pomodoro ${pomodoro.phase}`}>
        <PomodoroRing pomodoro={pomodoro} />
        <span className="phase">{pomodoro.phase === "focus" ? "Enfoque" : "Descanso"}</span>
        <div className="pomo-buttons">
          <button type="button" className="ghost" aria-label="Reiniciar" onClick={pomodoro.reset}>
            <svg aria-hidden="true" viewBox="0 0 24 24">
              <path d="M12 5V2L7 6l5 4V7a5 5 0 1 1-5 5H5a7 7 0 1 0 7-7z" />
            </svg>
          </button>
          <button
            type="button"
            className="primary"
            aria-label={pomodoro.running ? "Pausar" : "Iniciar"}
            onClick={pomodoro.toggle}
          >
            {pomodoro.running ? (
              <svg aria-hidden="true" viewBox="0 0 24 24">
                <path d="M6 5h4v14H6zM14 5h4v14h-4z" />
              </svg>
            ) : (
              <svg aria-hidden="true" viewBox="0 0 24 24">
                <path d="M7 4v16l13-8z" />
              </svg>
            )}
          </button>
          <button type="button" className="ghost" aria-label="Saltar fase" onClick={pomodoro.skip}>
            <svg aria-hidden="true" viewBox="0 0 24 24">
              <path d="M5 5v14l9-7zM15 5h3v14h-3z" />
            </svg>
          </button>
        </div>
      </section>
    </div>
  );
}

function PomodoroRing({ pomodoro }: { pomodoro: Pomodoro }) {
  const r = 38;
  const c = 2 * Math.PI * r;
  const id = `pomo-${pomodoro.phase}`;
  return (
    <div className="pomo-ring">
      <svg aria-hidden="true" width="92" height="92" viewBox="0 0 92 92">
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" className="g1" />
            <stop offset="1" className="g2" />
          </linearGradient>
        </defs>
        <circle cx="46" cy="46" r={r} fill="none" stroke="var(--surface-3)" strokeWidth="6" />
        <motion.circle
          cx="46"
          cy="46"
          r={r}
          fill="none"
          stroke={`url(#${id})`}
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={c}
          animate={{ strokeDashoffset: c * (1 - pomodoro.progress) }}
          transition={spring}
          transform="rotate(-90 46 46)"
        />
      </svg>
      <span className="pomo-time">{formatClock(pomodoro.remainingMs)}</span>
      <span className="pomo-total">{DURATIONS[pomodoro.phase] / 60_000} min</span>
    </div>
  );
}
