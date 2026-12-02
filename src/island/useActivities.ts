import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Activity } from "../shared/types";
import { useTauriEvent } from "../shared/useTauriEvent";

interface Entry {
  activity: Activity;
  updatedAt: number;
}

/**
 * Lista de actividades que llegan por la API local, ordenadas por prioridad
 * (y la más reciente primero cuando empatan). Respeta el `ttl` de cada una.
 */
export function useActivities(): Activity[] {
  const [entries, setEntries] = useState<Map<string, Entry>>(new Map());
  const timers = useRef(new Map<string, number>());

  const remove = useCallback((id: string) => {
    window.clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    setEntries((prev) => {
      if (!prev.has(id)) return prev;
      const next = new Map(prev);
      next.delete(id);
      return next;
    });
  }, []);

  useTauriEvent<Activity>("activity-upsert", (activity) => {
    setEntries((prev) => new Map(prev).set(activity.id, { activity, updatedAt: Date.now() }));
    window.clearTimeout(timers.current.get(activity.id));
    if (activity.ttl) {
      timers.current.set(
        activity.id,
        window.setTimeout(() => remove(activity.id), activity.ttl * 1000),
      );
    }
  });

  useTauriEvent<string>("activity-remove", remove);

  useEffect(() => {
    const all = timers.current;
    return () => all.forEach((t) => window.clearTimeout(t));
  }, []);

  return useMemo(
    () =>
      [...entries.values()]
        .sort(
          (a, b) =>
            (b.activity.priority ?? 0) - (a.activity.priority ?? 0) || b.updatedAt - a.updatedAt,
        )
        .map((e) => e.activity),
    [entries],
  );
}
