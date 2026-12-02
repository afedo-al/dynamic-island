import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { invoke } from "@tauri-apps/api/core";
import type { Activity } from "../shared/types";
import { useTauriEvent } from "../shared/useTauriEvent";
import { useActivities } from "./useActivities";

type Mode = "compact" | "active" | "expanded";

const TOP = 6;
const SIZES: Record<Mode, { w: number; h: number; r: number }> = {
  compact: { w: 170, h: 34, r: 17 },
  active: { w: 300, h: 40, r: 20 },
  expanded: { w: 400, h: 168, r: 30 },
};

// Cada propiedad anima con física de resorte, como en Bloom.
const spring = { type: "spring", stiffness: 420, damping: 34, mass: 0.9 } as const;
const fade = {
  initial: { opacity: 0, filter: "blur(4px)", scale: 0.96 },
  animate: { opacity: 1, filter: "blur(0px)", scale: 1 },
  exit: { opacity: 0, filter: "blur(4px)", scale: 0.96 },
  transition: { duration: 0.18 },
};

function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(t);
  }, []);
  return now;
}

/** El hover lo decide el backend (la ventana ignora el mouse fuera de la píldora). */
function useHover() {
  const [hover, setHover] = useState(false);
  const leaveTimer = useRef<number>(undefined);
  useTauriEvent<boolean>("island-hover", (inside) => {
    window.clearTimeout(leaveTimer.current);
    if (inside) setHover(true);
    else leaveTimer.current = window.setTimeout(() => setHover(false), 220);
  });
  return hover;
}

export function Island() {
  const activities = useActivities();
  const hover = useHover();
  const now = useClock();
  const top = activities[0];
  const mode: Mode = hover ? "expanded" : top ? "active" : "compact";
  const size = SIZES[mode];

  // Le dice al backend qué zona de la ventana debe capturar el mouse.
  useEffect(() => {
    const margin = 6;
    invoke("set_island_hit_rect", {
      x: (window.innerWidth - size.w) / 2 - margin,
      y: 0,
      width: size.w + margin * 2,
      height: TOP + size.h + margin,
    }).catch(() => {});
  }, [size.w, size.h]);

  const time = now.toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" });

  return (
    <div className="stage">
      <motion.div
        className="pill"
        style={{ top: TOP }}
        initial={false}
        animate={{ width: size.w, height: size.h, borderRadius: size.r }}
        transition={spring}
      >
        <AnimatePresence mode="popLayout" initial={false}>
          {mode === "compact" && (
            <motion.div key="compact" className="row compact" {...fade}>
              <span className="time">{time}</span>
            </motion.div>
          )}

          {mode === "active" && top && (
            <motion.div key={`active-${top.id}`} className="row" {...fade}>
              <ActivityIcon activity={top} />
              <span className="title">{top.title}</span>
              {top.progress !== undefined && <ProgressRing value={top.progress} color={top.accent} />}
              {activities.length > 1 && <span className="count">+{activities.length - 1}</span>}
            </motion.div>
          )}

          {mode === "expanded" && (
            <motion.div key="expanded" className="expanded" {...fade}>
              <header>
                <span className="time big">{time}</span>
                <span className="date">
                  {now.toLocaleDateString("es", { weekday: "long", day: "numeric", month: "long" })}
                </span>
              </header>
              {activities.length === 0 ? (
                <p className="empty">
                  Sin actividad. Envía eventos a <code>127.0.0.1:47800/activity</code>
                </p>
              ) : (
                <ul>
                  {activities.slice(0, 3).map((a) => (
                    <ActivityRow key={a.id} activity={a} />
                  ))}
                </ul>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  );
}

function ActivityIcon({ activity }: { activity: Activity }) {
  return (
    <span className="icon" style={{ background: activity.accent ?? "var(--surface-2)" }}>
      {activity.icon ?? activity.title.charAt(0).toUpperCase()}
    </span>
  );
}

function ActivityRow({ activity }: { activity: Activity }) {
  return (
    <motion.li layout transition={spring}>
      <ActivityIcon activity={activity} />
      <div className="text">
        <span className="title">{activity.title}</span>
        {(activity.subtitle || activity.source) && (
          <span className="subtitle">{activity.subtitle ?? activity.source}</span>
        )}
        {activity.progress !== undefined && (
          <div className="bar">
            <motion.div
              className="fill"
              style={{ background: activity.accent ?? "var(--accent)" }}
              animate={{ width: `${activity.progress * 100}%` }}
              transition={spring}
            />
          </div>
        )}
      </div>
    </motion.li>
  );
}

function ProgressRing({ value, color }: { value: number; color?: string }) {
  const r = 9;
  const c = 2 * Math.PI * r;
  return (
    <svg className="ring" width="24" height="24" viewBox="0 0 24 24" aria-label={`${Math.round(value * 100)}%`}>
      <circle cx="12" cy="12" r={r} fill="none" stroke="#ffffff22" strokeWidth="3" />
      <motion.circle
        cx="12"
        cy="12"
        r={r}
        fill="none"
        stroke={color ?? "var(--accent)"}
        strokeWidth="3"
        strokeLinecap="round"
        strokeDasharray={c}
        animate={{ strokeDashoffset: c * (1 - value) }}
        transition={spring}
        transform="rotate(-90 12 12)"
      />
    </svg>
  );
}
