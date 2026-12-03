import { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";

/**
 * Niveles del audio real (5 bandas, 0..1), unas 30 veces por segundo.
 *
 * No pasan por el estado de React: si no, cada actualización volvería a
 * dibujar el Island entero. Las barras se suscriben aquí y cambian su propio
 * estilo directamente. React solo se entera cuando el audio empieza o para.
 */

type Listener = (levels: number[]) => void;

const listeners = new Set<Listener>();
const activeListeners = new Set<(active: boolean) => void>();
let current: number[] = [0, 0, 0, 0, 0];
let active = false;
let started = false;

function start() {
  if (started) return;
  started = true;
  listen<number[]>("audio-levels", ({ payload }) => {
    current = payload;
    const nowActive = payload.some((v) => v > 0.01);
    if (nowActive !== active) {
      active = nowActive;
      for (const l of activeListeners) l(active);
    }
    for (const l of listeners) l(payload);
  }).catch(() => {});
}

/** Recibe cada actualización de niveles (fuera de React). */
export function subscribeLevels(listener: Listener): () => void {
  start();
  listeners.add(listener);
  listener(current);
  return () => listeners.delete(listener);
}

/** ¿Está sonando algo con niveles reales? Solo cambia al empezar o parar. */
export function useLevelsActive(enabled: boolean): boolean {
  const [value, setValue] = useState(active);
  useEffect(() => {
    if (!enabled) return;
    start();
    setValue(active);
    activeListeners.add(setValue);
    return () => {
      activeListeners.delete(setValue);
    };
  }, [enabled]);
  return enabled && value;
}
