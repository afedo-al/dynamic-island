import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { AnimatePresence, motion } from "motion/react";
import { invoke } from "@tauri-apps/api/core";
import type { Activity } from "../shared/types";
import { useTauriEvent } from "../shared/useTauriEvent";
import { useAmbientColor } from "../shared/useAmbientColor";
import { useActivities } from "./useActivities";
import { MediaCard, MediaCompact, useMedia } from "./Media";
import { formatClock, usePomodoro, type Pomodoro } from "./usePomodoro";
import { useSystem } from "./useSystem";
import { CalendarPanel } from "./panels/CalendarPanel";
import { BatteryIcon, ControlPanel } from "./panels/ControlPanel";

type Mode = "compact" | "music" | "active" | "expanded";
type Tab = "now" | "calendar" | "control";

const TOP = 6;
const EXPANDED_W = 440;
const CHROME_H = 14 + 32 + 12 + 16; // padding + pestañas + separación + padding
const PILLS: Record<Exclude<Mode, "expanded">, { w: number; h: number }> = {
  compact: { w: 196, h: 34 },
  music: { w: 290, h: 38 },
  active: { w: 320, h: 40 },
};

// Física de resorte para la morfología, como la Dynamic Island.
const morph = { type: "spring", stiffness: 380, damping: 30, mass: 0.85 } as const;
const fade = {
  initial: { opacity: 0, filter: "blur(6px)", scale: 0.94 },
  animate: { opacity: 1, filter: "blur(0px)", scale: 1 },
  exit: { opacity: 0, filter: "blur(6px)", scale: 0.94 },
  transition: { duration: 0.2 },
};

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: "now", label: "Ahora", icon: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 4v5l3.5 2" },
  { id: "calendar", label: "Calendario", icon: "M7 3v3M17 3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z" },
  { id: "control", label: "Control", icon: "M4 7h10M18 7h2M4 17h2M10 17h10M16 4v6M8 14v6" },
];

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
    else leaveTimer.current = window.setTimeout(() => setHover(false), 260);
  });
  return hover;
}

/** El Pomodoro se muestra en la píldora como una actividad más. */
function pomodoroActivities(p: Pomodoro): Activity[] {
  if (p.justFinished) {
    return [{
      id: "pomodoro-done",
      title: p.phase === "break" ? "¡Buen trabajo! Toca descansar" : "Descanso terminado",
      icon: p.phase === "break" ? "☕" : "◎",
      accent: "#f97316",
      priority: 50,
    }];
  }
  if (!p.running) return [];
  return [{
    id: "pomodoro",
    title: `${p.phase === "focus" ? "Enfoque" : "Descanso"} · ${formatClock(p.remainingMs)}`,
    icon: p.phase === "focus" ? "◎" : "☕",
    accent: p.phase === "focus" ? "#f97316" : "#22c55e",
    progress: p.progress,
    priority: 1,
  }];
}

export function Island() {
  const external = useActivities();
  const media = useMedia();
  const system = useSystem();
  const pomodoro = usePomodoro();
  const hover = useHover();
  const now = useClock();
  const [tab, setTab] = useState<Tab>("now");
  const ambient = useAmbientColor(media?.artwork);

  const activities = useMemo(
    () => [...pomodoroActivities(pomodoro), ...external].sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0)),
    [pomodoro, external],
  );
  const top = activities[0];

  // Una actividad con prioridad > 0 le gana a la música; la música le gana al resto.
  const urgent = top && (top.priority ?? 0) > 0;
  const mode: Mode = hover
    ? "expanded"
    : urgent
      ? "active"
      : media?.playing
        ? "music"
        : top
          ? "active"
          : "compact";

  const size = useMemo(() => {
    if (mode !== "expanded") return { ...PILLS[mode], r: PILLS[mode].h / 2 };
    let content: number;
    if (tab === "calendar") content = 206;
    else if (tab === "control") content = 154;
    else if (media) content = 132 + (activities.length ? 10 + Math.min(activities.length, 2) * 46 : 0);
    else content = 48 + (activities.length ? Math.min(activities.length, 3) * 46 : 40);
    return { w: EXPANDED_W, h: CHROME_H + content, r: 32 };
  }, [mode, tab, media, activities.length]);

  // Le dice al backend qué zona de la ventana debe capturar el mouse.
  useEffect(() => {
    const margin = 8;
    invoke("set_island_hit_rect", {
      x: (window.innerWidth - size.w) / 2 - margin,
      y: 0,
      width: size.w + margin * 2,
      height: TOP + size.h + margin,
    }).catch(() => {});
  }, [size.w, size.h]);

  const time = now.toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" });
  const glowing = mode === "music" || (mode === "expanded" && tab === "now" && !!media);

  return (
    <div className="stage" style={{ "--ambient": ambient } as CSSProperties}>
      <motion.div
        className={`pill shine ${glowing ? "glowing" : ""}`}
        style={{ top: TOP }}
        initial={false}
        animate={{ width: size.w, height: size.h, borderRadius: size.r }}
        transition={morph}
      >
        {glowing && media?.artwork && <div className="ambient-wash" />}
        <AnimatePresence mode="popLayout" initial={false}>
          {mode === "compact" && (
            <motion.div key="compact" className="row compact" {...fade}>
              <span className="time">{time}</span>
              {system?.battery && (
                <span className={`battery ${system.battery.percent <= 20 && !system.battery.charging ? "low" : ""}`}>
                  <BatteryIcon {...system.battery} />
                  {system.battery.percent}
                </span>
              )}
            </motion.div>
          )}

          {mode === "music" && media && (
            <motion.div key="music" className="row" {...fade}>
              <MediaCompact media={media} />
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
              <nav className="tabs" role="tablist">
                {TABS.map((t) => (
                  <button
                    key={t.id}
                    role="tab"
                    aria-selected={tab === t.id}
                    className={tab === t.id ? "active" : ""}
                    onClick={() => setTab(t.id)}
                  >
                    {tab === t.id && <motion.span layoutId="tab-highlight" className="tab-highlight" transition={morph} />}
                    <svg viewBox="0 0 24 24"><path d={t.icon} /></svg>
                    <span>{t.label}</span>
                  </button>
                ))}
                <span className="tabs-time">{time}</span>
              </nav>

              <AnimatePresence mode="popLayout" initial={false}>
                <motion.div key={tab} className="panel" {...fade}>
                  {tab === "now" && <NowPanel media={media} activities={activities} now={now} />}
                  {tab === "calendar" && <CalendarPanel pomodoro={pomodoro} />}
                  {tab === "control" && <ControlPanel stats={system} />}
                </motion.div>
              </AnimatePresence>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  );
}

function NowPanel({ media, activities, now }: { media: ReturnType<typeof useMedia>; activities: Activity[]; now: Date }) {
  if (media) {
    return (
      <>
        <MediaCard media={media} />
        {activities.length > 0 && (
          <ul className="activity-list">
            {activities.slice(0, 2).map((a) => <ActivityRow key={a.id} activity={a} />)}
          </ul>
        )}
      </>
    );
  }
  return (
    <>
      <header className="now-header">
        <span className="date">
          {now.toLocaleDateString("es", { weekday: "long", day: "numeric", month: "long" })}
        </span>
      </header>
      {activities.length === 0 ? (
        <p className="empty">
          Todo tranquilo. Pon música o envía eventos a <code>127.0.0.1:47800</code>
        </p>
      ) : (
        <ul className="activity-list">
          {activities.slice(0, 3).map((a) => <ActivityRow key={a.id} activity={a} />)}
        </ul>
      )}
    </>
  );
}

function ActivityIcon({ activity }: { activity: Activity }) {
  const accent = activity.accent ?? "var(--accent)";
  return (
    <span
      className="icon"
      style={{
        background: `color-mix(in srgb, ${accent} 22%, transparent)`,
        color: accent,
        boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${accent} 35%, transparent)`,
      }}
    >
      {activity.icon ?? activity.title.charAt(0).toUpperCase()}
    </span>
  );
}

function ActivityRow({ activity }: { activity: Activity }) {
  return (
    <motion.li layout transition={morph}>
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
              transition={morph}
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
      <circle cx="12" cy="12" r={r} fill="none" stroke="#ffffff1f" strokeWidth="3" />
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
        transition={morph}
        transform="rotate(-90 12 12)"
      />
    </svg>
  );
}
