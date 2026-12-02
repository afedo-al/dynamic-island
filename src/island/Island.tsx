import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { AnimatePresence, motion } from "motion/react";
import { invoke } from "@tauri-apps/api/core";
import type { Activity } from "../shared/types";
import { useTauriEvent } from "../shared/useTauriEvent";
import { useAmbientColor } from "../shared/useAmbientColor";
import { useSettings } from "../shared/useSettings";
import { useActivities } from "./useActivities";
import { MediaCard, MediaCompact, useMedia } from "./Media";
import { formatClock, usePomodoro, type Pomodoro } from "./usePomodoro";
import { useSystem } from "./useSystem";
import { useAudioLevels, useShelf, useHud, useWeather, weatherInfo, type Hud } from "./useIslandData";
import { CalendarPanel } from "./panels/CalendarPanel";
import { BatteryIcon, ControlPanel } from "./panels/ControlPanel";
import { FilesPanel } from "./panels/FilesPanel";

type Mode = "compact" | "music" | "active" | "hud" | "expanded";
type Tab = "now" | "calendar" | "files" | "control";

const TOP = 6;
const EXPANDED_W = 440;
const CHROME_H = 14 + 32 + 12 + 16; // padding + pestañas + separación + padding
const PILLS: Record<Exclude<Mode, "expanded">, { w: number; h: number }> = {
  compact: { w: 196, h: 34 },
  music: { w: 290, h: 38 },
  active: { w: 320, h: 40 },
  hud: { w: 250, h: 38 },
};

// Física de resorte para la morfología.
const morph = { type: "spring", stiffness: 380, damping: 30, mass: 0.85 } as const;
const fade = {
  initial: { opacity: 0, filter: "blur(6px)", scale: 0.94 },
  animate: { opacity: 1, filter: "blur(0px)", scale: 1 },
  exit: { opacity: 0, filter: "blur(6px)", scale: 0.94 },
  transition: { duration: 0.2 },
};

const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: "now", label: "Ahora", icon: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 4v5l3.5 2" },
  { id: "calendar", label: "Agenda", icon: "M7 3v3M17 3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z" },
  { id: "files", label: "Archivos", icon: "M4 7a2 2 0 0 1 2-2h4l2 2h6a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" },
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
  const [settings] = useSettings();
  const external = useActivities();
  const media = useMedia();
  const system = useSystem();
  const pomodoro = usePomodoro();
  const levels = useAudioLevels();
  const hud = useHud();
  const weather = useWeather(settings);
  const shelf = useShelf();
  const hover = useHover();
  const now = useClock();
  const [tab, setTab] = useState<Tab>("now");
  const ambient = useAmbientColor(settings.ambient ? media?.artwork : null, settings.accent);

  // Al arrastrar archivos encima, el Island se abre en "Archivos".
  useEffect(() => {
    if (shelf.dragging) setTab("files");
  }, [shelf.dragging]);

  const activities = useMemo(
    () => [...pomodoroActivities(pomodoro), ...external].sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0)),
    [pomodoro, external],
  );
  const top = activities[0];

  // Orden de importancia: abierto > volumen > actividad urgente > música > actividad > reposo.
  const urgent = top && (top.priority ?? 0) > 0;
  const mode: Mode =
    hover || shelf.dragging
      ? "expanded"
      : hud
        ? "hud"
        : urgent
          ? "active"
          : media?.playing
            ? "music"
            : top
              ? "active"
              : "compact";

  const size = useMemo(() => {
    if (mode === "compact") return { w: PILLS.compact.w + (weather ? 52 : 0), h: PILLS.compact.h, r: PILLS.compact.h / 2 };
    if (mode !== "expanded") return { ...PILLS[mode], r: PILLS[mode].h / 2 };
    const actionRows = (list: Activity[]) => list.reduce((n, a) => n + (a.actions?.length ? 34 : 0), 0);
    let content: number;
    if (tab === "calendar") content = 206;
    else if (tab === "control") content = 206; // volumen + brillo + mosaicos + medidores
    else if (tab === "files")
      content = shelf.items.length && !shelf.dragging ? Math.min(2, Math.ceil(shelf.items.length / 6)) * 66 + 34 : 110;
    else if (media) {
      const shown = activities.slice(0, 2);
      content = 132 + (shown.length ? 10 + shown.length * 46 + actionRows(shown) : 0);
    } else {
      const shown = activities.slice(0, 3);
      content = 48 + (shown.length ? shown.length * 46 + actionRows(shown) : 40);
    }
    return { w: EXPANDED_W, h: CHROME_H + content, r: 32 };
  }, [mode, tab, media, activities, weather, shelf.items.length, shelf.dragging]);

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

  const time = now.toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit", hour12: !settings.clock24 });
  const glowing = settings.ambient && (mode === "music" || (mode === "expanded" && tab === "now" && !!media));
  const wx = weather && weatherInfo(weather.code, weather.isDay);

  return (
    <div className="stage" style={{ "--ambient": ambient } as CSSProperties}>
      <motion.div
        className={`pill shine ${glowing ? "glowing" : ""} ${shelf.dragging ? "dropping" : ""}`}
        style={{ top: TOP }}
        initial={false}
        animate={{ width: size.w, height: size.h, borderRadius: size.r }}
        transition={morph}
      >
        {glowing && media?.artwork && <div className="ambient-wash" />}
        <AnimatePresence mode="popLayout" initial={false}>
          {mode === "compact" && (
            <motion.div key="compact" className="row compact" {...fade}>
              {weather && wx && (
                <span className="weather" title={`${wx.label} · ${settings.weatherCity}`}>
                  <span className="weather-icon">{wx.icon}</span>
                  {weather.temp}°
                </span>
              )}
              <span className="time">{time}</span>
              {system?.battery ? (
                <span className={`battery ${system.battery.percent <= 20 && !system.battery.charging ? "low" : ""}`}>
                  <BatteryIcon {...system.battery} />
                  {system.battery.percent}
                </span>
              ) : (
                <span className="battery-spacer" />
              )}
            </motion.div>
          )}

          {mode === "hud" && hud && (
            <motion.div key={`hud-${hud.kind}`} className={`row hud ${hud.kind}`} {...fade}>
              <HudGlyph hud={hud} />
              <div className="hud-track">
                <motion.div
                  className="hud-fill"
                  initial={false}
                  animate={{ width: `${hud.muted ? 0 : hud.level * 100}%` }}
                  transition={{ type: "spring", stiffness: 600, damping: 40 }}
                />
              </div>
              <span className="hud-value">{hud.muted ? "—" : Math.round(hud.level * 100)}</span>
            </motion.div>
          )}

          {mode === "music" && media && (
            <motion.div key="music" className="row" {...fade}>
              <MediaCompact media={media} levels={settings.visualizer ? levels : null} />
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
                <button className="gear" aria-label="Ajustes" title="Ajustes" onClick={() => invoke("open_settings").catch(() => {})}>
                  <svg viewBox="0 0 24 24"><path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.8 1.2V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-2.8-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.7 1.7 0 0 0 3.1 14H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.2-2.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.7 1.7 0 0 0 10 3.1V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 2.8 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0 1.2 2.8H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></svg>
                </button>
              </nav>

              <AnimatePresence mode="popLayout" initial={false}>
                <motion.div key={tab} className="panel" {...fade}>
                  {tab === "now" && (
                    <NowPanel
                      media={media}
                      levels={settings.visualizer ? levels : null}
                      activities={activities}
                      now={now}
                      time={time}
                      weather={wx && weather ? `${wx.icon} ${weather.temp}° · ${wx.label}` : null}
                    />
                  )}
                  {tab === "calendar" && <CalendarPanel pomodoro={pomodoro} />}
                  {tab === "files" && <FilesPanel items={shelf.items} dragging={shelf.dragging} />}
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

function HudGlyph({ hud }: { hud: Hud }) {
  if (hud.kind === "brightness") {
    // Sol cuyos rayos crecen con el brillo.
    const ray = 1.5 + hud.level * 2.5;
    return (
      <svg className="hud-icon sun" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="4" fill="currentColor" />
        {Array.from({ length: 8 }, (_, i) => {
          const a = (i * Math.PI) / 4;
          const [c, s] = [Math.cos(a), Math.sin(a)];
          return (
            <line
              key={i}
              x1={12 + c * 6.5}
              y1={12 + s * 6.5}
              x2={12 + c * (6.5 + ray)}
              y2={12 + s * (6.5 + ray)}
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
          );
        })}
      </svg>
    );
  }
  const waves = hud.muted ? 0 : hud.level > 0.66 ? 3 : hud.level > 0.33 ? 2 : hud.level > 0 ? 1 : 0;
  return (
    <svg className="hud-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" />
      {hud.muted && <path d="M16 9l5 5m0-5-5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />}
      {[1, 2, 3].map((n) => (
        <path
          key={n}
          d={n === 1 ? "M15.5 10a3 3 0 0 1 0 4" : n === 2 ? "M17.5 8a6 6 0 0 1 0 8" : "M19.5 6a9 9 0 0 1 0 12"}
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          fill="none"
          opacity={waves >= n ? 1 : 0.18}
        />
      ))}
    </svg>
  );
}

function NowPanel({
  media,
  levels,
  activities,
  now,
  time,
  weather,
}: {
  media: ReturnType<typeof useMedia>;
  levels: number[] | null;
  activities: Activity[];
  now: Date;
  time: string;
  weather: string | null;
}) {
  if (media) {
    return (
      <>
        <MediaCard media={media} levels={levels} />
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
        <span className="now-meta">{weather ?? time}</span>
      </header>
      {activities.length === 0 ? (
        <p className="empty">
          Todo tranquilo. Pon música, suelta archivos aquí o envía eventos a <code>127.0.0.1:47800</code>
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
  const [sent, setSent] = useState<string | null>(null);
  const press = (actionId: string) => {
    setSent(actionId);
    invoke("activity_action", { activityId: activity.id, actionId }).catch(() => {});
    window.setTimeout(() => setSent(null), 1200);
  };
  return (
    <motion.li layout transition={morph} className={activity.actions?.length ? "with-actions" : ""}>
      <div className="activity-main">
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
      </div>
      {activity.actions?.length ? (
        <div className="activity-actions">
          {activity.actions.map((a) => (
            <motion.button key={a.id} whileTap={{ scale: 0.92 }} onClick={() => press(a.id)} className={sent === a.id ? "sent" : ""}>
              {sent === a.id ? "✓" : a.label}
            </motion.button>
          ))}
        </div>
      ) : null}
    </motion.li>
  );
}

function ProgressRing({ value, color }: { value: number; color?: string }) {
  const r = 9;
  const c = 2 * Math.PI * r;
  return (
    <svg className="ring" width="24" height="24" viewBox="0 0 24 24" aria-label={`${Math.round(value * 100)}%`}>
      <circle cx="12" cy="12" r={r} fill="none" stroke="rgb(127 127 127 / 0.25)" strokeWidth="3" />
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
