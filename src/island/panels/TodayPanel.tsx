import { useEffect, useState, type FormEvent, type ReactElement } from "react";
import { AnimatePresence, motion } from "motion/react";
import type { SystemStats } from "../../shared/types";
import type { Settings, WidgetKind } from "../../shared/useSettings";
import { weatherInfo, type Weather } from "../useIslandData";
import { formatClock, type Pomodoro } from "../usePomodoro";
import type { Tasks } from "../useTasks";

const spring = { type: "spring", stiffness: 420, damping: 32 } as const;
const WEEK = ["L", "M", "X", "J", "V", "S", "D"];

interface Props {
  now: Date;
  settings: Settings;
  weather: Weather | null;
  system: SystemStats | null;
  pomodoro: Pomodoro;
  tasks: Tasks;
}

/** Pestaña "Hoy": tu día de un vistazo, dos widgets y las tareas. */
export function TodayPanel(props: Props & { adding: boolean; setAdding: (v: boolean) => void }) {
  return (
    <div className="today">
      <DayCard {...props} />
      <div className="widgets">
        <Widget kind={props.settings.widgetA} {...props} />
        <Widget kind={props.settings.widgetB} {...props} />
      </div>
      <TaskList tasks={props.tasks} adding={props.adding} setAdding={props.setAdding} />
    </div>
  );
}

// ---------- Tarjeta del día ----------

function DayCard({ now, settings, weather, tasks }: Props) {
  const wx = weather && weatherInfo(weather.code, weather.isDay);
  const monday = new Date(now);
  monday.setDate(now.getDate() - ((now.getDay() + 6) % 7));
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    return d;
  });
  const city = settings.weatherCity.split(",")[0];

  return (
    <section className="day-card">
      <div className="day-date">
        <span className="day-month">{now.toLocaleDateString("es", { month: "short" }).replace(".", "")}</span>
        <span className="day-num">{now.getDate()}</span>
        <span className="day-week">{now.toLocaleDateString("es", { weekday: "long" })}</span>
        {city && <span className="day-city">{city}</span>}
      </div>

      <div className="day-weather">
        {weather && wx ? (
          <>
            <span className="day-cond" title={wx.label}>
              <span className="day-icon">{wx.icon}</span>
              <span className="day-cond-text">{wx.label}</span>
            </span>
            <span className="day-temp">{weather.temp}°</span>
            {weather.max !== null && weather.min !== null && (
              <span className="day-hl">
                Máx {weather.max}° · Mín {weather.min}°
              </span>
            )}
          </>
        ) : (
          <span className="day-noweather">Elige tu ciudad en Ajustes para ver el clima</span>
        )}
      </div>

      <div className="day-side">
        <span className="day-label">Esta semana</span>
        <div className="week-strip">
          {days.map((d, i) => {
            const isToday = d.toDateString() === now.toDateString();
            return (
              <span key={i} className={`wk ${isToday ? "today" : ""}`}>
                <small>{WEEK[i]}</small>
                {d.getDate()}
                {isToday && <motion.i layoutId="week-dot" className="wk-dot" />}
              </span>
            );
          })}
        </div>
        <span className="day-tasks">
          {tasks.pending === 0
            ? "Sin tareas pendientes"
            : `${tasks.pending} ${tasks.pending === 1 ? "tarea" : "tareas"} hoy`}
        </span>
        {tasks.next && (
          <span className="day-next">
            Siguiente: {tasks.next.text}
            {tasks.next.time ? `, ${tasks.next.time}` : ""}
          </span>
        )}
      </div>
    </section>
  );
}

// ---------- Widgets ----------

/** Fase lunar (0 = nueva, 0.5 = llena) a partir de una luna nueva conocida. */
function moonPhase(d: Date) {
  const synodic = 29.530588853;
  const knownNew = Date.UTC(2000, 0, 6, 18, 14);
  const days = (d.getTime() - knownNew) / 86_400_000;
  const phase = (((days % synodic) + synodic) % synodic) / synodic;
  const illum = (1 - Math.cos(2 * Math.PI * phase)) / 2;
  const names = [
    ["🌑", "Luna nueva"],
    ["🌒", "Creciente"],
    ["🌓", "Cuarto creciente"],
    ["🌔", "Gibosa creciente"],
    ["🌕", "Luna llena"],
    ["🌖", "Gibosa menguante"],
    ["🌗", "Cuarto menguante"],
    ["🌘", "Menguante"],
  ];
  const [icon, name] = names[Math.round(phase * 8) % 8];
  return { icon, name, illum };
}

function WorldClock({ tz, now }: { tz: string; now: Date }) {
  let time = "--:--";
  let offset = "";
  try {
    time = now.toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit", timeZone: tz });
    const there = new Date(now.toLocaleString("en-US", { timeZone: tz }));
    const here = new Date(now.toLocaleString("en-US"));
    const diff = Math.round((there.getTime() - here.getTime()) / 3_600_000);
    offset = diff === 0 ? "Misma hora" : `${diff > 0 ? "+" : ""}${diff} h`;
  } catch {
    offset = "Zona no válida";
  }
  const city = tz.split("/").pop()?.replace(/_/g, " ") ?? tz;
  return (
    <>
      <span className="w-label">{city}</span>
      <span className="w-big">{time}</span>
      <span className="w-sub">{offset}</span>
    </>
  );
}

function Widget({ kind, now, settings, weather, system, pomodoro, tasks }: Props & { kind: WidgetKind }) {
  let body: ReactElement;
  switch (kind) {
    case "weather": {
      const wx = weather && weatherInfo(weather.code, weather.isDay);
      body = wx && weather ? (
        <>
          <span className="w-label">{settings.weatherCity.split(",")[0] || "Clima"}</span>
          <span className="w-big">
            {wx.icon} {weather.temp}°
          </span>
          <span className="w-sub">{wx.label}</span>
        </>
      ) : (
        <>
          <span className="w-label">Clima</span>
          <span className="w-sub">Sin ciudad</span>
        </>
      );
      break;
    }
    case "worldclock":
      body = <WorldClock tz={settings.worldClockTz} now={now} />;
      break;
    case "moon": {
      const m = moonPhase(now);
      body = (
        <>
          <span className="w-label">Luna</span>
          <span className="w-big">{m.icon}</span>
          <span className="w-sub">
            {m.name} · {Math.round(m.illum * 100)}%
          </span>
        </>
      );
      break;
    }
    case "battery": {
      const b = system?.battery;
      body = (
        <>
          <span className="w-label">Batería</span>
          <span className="w-big">{b ? `${b.percent}%` : "—"}</span>
          <span className="w-sub">{b ? (b.charging ? "Cargando" : "Con batería") : "Sin batería"}</span>
          {b && (
            <span className="w-bar">
              <motion.i animate={{ width: `${b.percent}%` }} transition={spring} />
            </span>
          )}
        </>
      );
      break;
    }
    case "system":
      body = (
        <>
          <span className="w-label">Sistema</span>
          <span className="w-big">{system?.cpu ?? 0}%</span>
          <span className="w-sub">CPU · RAM {system?.ram ?? 0}%</span>
          <span className="w-bar">
            <motion.i animate={{ width: `${system?.cpu ?? 0}%` }} transition={spring} />
          </span>
        </>
      );
      break;
    case "pomodoro":
      body = (
        <button className="w-button" onClick={pomodoro.toggle}>
          <span className="w-label">{pomodoro.phase === "focus" ? "Enfoque" : "Descanso"}</span>
          <span className="w-big">{formatClock(pomodoro.remainingMs)}</span>
          <span className="w-sub">{pomodoro.running ? "Toca para pausar" : "Toca para empezar"}</span>
        </button>
      );
      break;
    case "nexttask":
      body = (
        <>
          <span className="w-label">Siguiente tarea</span>
          <span className="w-big small">{tasks.next ? tasks.next.time ?? "Hoy" : "Libre"}</span>
          <span className="w-sub">{tasks.next ? tasks.next.text : "Nada pendiente"}</span>
        </>
      );
      break;
  }
  return <section className={`widget w-${kind}`}>{body}</section>;
}

// ---------- Tareas ----------

function TaskList({
  tasks,
  adding,
  setAdding,
}: {
  tasks: Tasks;
  adding: boolean;
  setAdding: (v: boolean) => void;
}) {
  const [text, setText] = useState("");
  const [time, setTime] = useState("");

  // Al cerrar el formulario se limpia.
  useEffect(() => {
    if (!adding) {
      setText("");
      setTime("");
    }
  }, [adding]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    tasks.add(text, time);
    setText("");
    setTime("");
  };

  const shown = tasks.today.slice(0, 3);

  return (
    <section className="tasks">
      <header>
        <span className="day-label">Tareas</span>
        <button className="task-add" onClick={() => setAdding(!adding)} aria-expanded={adding}>
          {adding ? "Cerrar" : "+ Añadir"}
        </button>
      </header>

      <AnimatePresence initial={false}>
        {adding && (
          <motion.form
            key="form"
            className="task-form"
            onSubmit={submit}
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 32 }}
            exit={{ opacity: 0, height: 0 }}
            transition={spring}
          >
            <input
              autoFocus
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Nueva tarea…"
              maxLength={120}
              aria-label="Texto de la tarea"
            />
            <input type="time" value={time} onChange={(e) => setTime(e.target.value)} aria-label="Hora (opcional)" />
            <button type="submit" disabled={!text.trim()}>
              Añadir
            </button>
          </motion.form>
        )}
      </AnimatePresence>

      {shown.length === 0 && !adding ? (
        <p className="tasks-empty">Nada para hoy. Añade una tarea y te avisaré a su hora.</p>
      ) : (
        <ul>
          <AnimatePresence initial={false}>
            {shown.map((t) => (
              <motion.li
                key={t.id}
                layout
                className={t.done ? "done" : ""}
                initial={{ opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 8 }}
                transition={spring}
              >
                <button className="check" onClick={() => tasks.toggle(t.id)} aria-label={t.done ? "Marcar pendiente" : "Marcar hecha"}>
                  <AnimatePresence>
                    {t.done && (
                      <motion.svg viewBox="0 0 24 24" initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }}>
                        <path d="M5 12.5 10 17 19 7" />
                      </motion.svg>
                    )}
                  </AnimatePresence>
                </button>
                <span className="task-text">{t.text}</span>
                {t.time && <span className="task-time">{t.time}</span>}
                <button className="task-del" onClick={() => tasks.remove(t.id)} aria-label="Borrar tarea">
                  ×
                </button>
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}
    </section>
  );
}

/** Alto del panel "Hoy" para el cálculo del tamaño del Island. */
export function todayHeight(tasks: Tasks, adding = false) {
  const rows = Math.min(tasks.today.length, 3);
  return 104 + 10 + 74 + 10 + 24 + (adding ? 38 : 0) + (rows ? rows * 30 : 34);
}
