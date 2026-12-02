import { useCallback, useEffect, useMemo, useState } from "react";
import type { Activity } from "../shared/types";

/** Tarea del día. `time` es opcional ("HH:MM"); si la tiene, avisa a esa hora. */
export interface Task {
  id: string;
  text: string;
  date: string; // "YYYY-MM-DD"
  time?: string; // "HH:MM"
  done: boolean;
  /** Ya se avisó (o se pospuso hasta `snoozeUntil`). */
  reminded?: boolean;
  snoozeUntil?: number;
}

const KEY = "dynamic-island.tasks";
const MAX_TASKS = 200;

export function dayKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function minutesOf(time?: string) {
  if (!time) return Infinity;
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

function load(): Task[] {
  try {
    const raw = localStorage.getItem(KEY);
    const list = raw ? (JSON.parse(raw) as Task[]) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function save(tasks: Task[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(tasks.slice(-MAX_TASKS)));
  } catch {
    /* sin almacenamiento: las tareas duran hasta cerrar la app */
  }
}

/**
 * Lista de tareas con recordatorios. Cuando llega la hora de una tarea,
 * aparece como actividad en el Island con los botones "Hecho" y "+10 min".
 */
export function useTasks() {
  const [tasks, setTasks] = useState<Task[]>(load);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => save(tasks), [tasks]);

  // Comprobar recordatorios cada 15 s (y refrescar "hoy" a medianoche).
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(t);
  }, []);

  const today = dayKey(new Date(now));
  const todays = useMemo(
    () => tasks.filter((t) => t.date === today).sort((a, b) => Number(a.done) - Number(b.done) || minutesOf(a.time) - minutesOf(b.time)),
    [tasks, today],
  );

  const add = useCallback((text: string, time?: string) => {
    const clean = text.trim().slice(0, 120);
    if (!clean) return;
    setTasks((list) => [
      ...list,
      { id: crypto.randomUUID(), text: clean, date: dayKey(), time: time || undefined, done: false },
    ]);
  }, []);

  const toggle = useCallback((id: string) => {
    setTasks((list) => list.map((t) => (t.id === id ? { ...t, done: !t.done, reminded: true } : t)));
  }, []);

  const remove = useCallback((id: string) => {
    setTasks((list) => list.filter((t) => t.id !== id));
  }, []);

  const snooze = useCallback((id: string, minutes = 10) => {
    setTasks((list) =>
      list.map((t) => (t.id === id ? { ...t, reminded: false, snoozeUntil: Date.now() + minutes * 60_000 } : t)),
    );
  }, []);

  // Tareas cuya hora ya llegó y que aún no están hechas → avisos.
  const due = useMemo(() => {
    const d = new Date(now);
    const mins = d.getHours() * 60 + d.getMinutes();
    return todays.filter(
      (t) =>
        !t.done &&
        t.time &&
        minutesOf(t.time) <= mins &&
        (t.snoozeUntil ? now >= t.snoozeUntil : !t.reminded),
    );
  }, [todays, now]);

  const reminders: Activity[] = useMemo(
    () =>
      due.map((t) => ({
        id: `task-${t.id}`,
        title: t.text,
        subtitle: `Tarea de las ${t.time}`,
        icon: "✓",
        accent: "#38bdf8",
        priority: 40,
        actions: [
          { id: "done", label: "Hecho" },
          { id: "snooze", label: "+10 min" },
        ],
      })),
    [due],
  );

  /** Respuesta a los botones del aviso. Devuelve true si era una tarea. */
  const handleAction = useCallback(
    (activityId: string, actionId: string) => {
      if (!activityId.startsWith("task-")) return false;
      const id = activityId.slice(5);
      if (actionId === "done") toggle(id);
      else snooze(id);
      return true;
    },
    [toggle, snooze],
  );

  const next = todays.find((t) => !t.done && t.time && minutesOf(t.time) >= new Date(now).getHours() * 60 + new Date(now).getMinutes())
    ?? todays.find((t) => !t.done);
  const pending = todays.filter((t) => !t.done).length;

  return { today: todays, pending, next, add, toggle, remove, reminders, handleAction };
}

export type Tasks = ReturnType<typeof useTasks>;
