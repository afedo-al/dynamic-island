import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import type { Settings } from "../shared/useSettings";
import { useTauriEvent } from "../shared/useTauriEvent";

/** 5 bandas (graves → agudos) del audio real, 0..1. */
export function useAudioLevels(): number[] | null {
  const [levels, setLevels] = useState<number[] | null>(null);
  useTauriEvent<number[]>("audio-levels", (l) => setLevels(l.some((v) => v > 0.01) ? l : null));
  return levels;
}

export interface Hud {
  kind: "volume" | "brightness";
  /** 0..1 */
  level: number;
  muted: boolean;
}

/** Al cambiar el volumen o el brillo, el Island lo muestra ~1.6 s. */
export function useHud(): Hud | null {
  const [hud, setHud] = useState<Hud | null>(null);
  const timer = useRef<number>(undefined);
  const show = (h: Hud) => {
    setHud(h);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setHud(null), 1600);
  };
  useTauriEvent<{ level: number; muted: boolean }>("volume-change", (v) => show({ kind: "volume", ...v }));
  useTauriEvent<number>("brightness-change", (b) => show({ kind: "brightness", level: b / 100, muted: false }));
  return hud;
}

export interface Weather {
  temp: number;
  code: number;
  isDay: boolean;
  /** Máxima y mínima de hoy. */
  max: number | null;
  min: number | null;
}

/** Clima actual (Open-Meteo, sin clave). Se refresca cada 20 min. */
export function useWeather(s: Settings): Weather | null {
  const [weather, setWeather] = useState<Weather | null>(null);
  useEffect(() => {
    if (s.weatherLat == null || s.weatherLon == null) {
      setWeather(null);
      return;
    }
    let cancelled = false;
    const load = async () => {
      try {
        const unit = s.tempUnit === "f" ? "fahrenheit" : "celsius";
        const url =
          `https://api.open-meteo.com/v1/forecast?latitude=${s.weatherLat}&longitude=${s.weatherLon}` +
          `&current=temperature_2m,weather_code,is_day` +
          `&daily=temperature_2m_max,temperature_2m_min&forecast_days=1&timezone=auto` +
          `&temperature_unit=${unit}`;
        const data = await (await fetch(url)).json();
        if (!cancelled && data.current) {
          const round = (v: unknown) => (typeof v === "number" ? Math.round(v) : null);
          setWeather({
            temp: Math.round(data.current.temperature_2m),
            code: data.current.weather_code,
            isDay: data.current.is_day === 1,
            max: round(data.daily?.temperature_2m_max?.[0]),
            min: round(data.daily?.temperature_2m_min?.[0]),
          });
        }
      } catch {
        /* sin conexión: se reintenta en el próximo ciclo */
      }
    };
    load();
    const t = window.setInterval(load, 20 * 60_000);
    return () => {
      cancelled = true;
      window.clearInterval(t);
    };
  }, [s.weatherLat, s.weatherLon, s.tempUnit]);
  return weather;
}

/** Códigos WMO → símbolo y descripción. */
export function weatherInfo(code: number, isDay: boolean): { icon: string; label: string } {
  if (code === 0) return { icon: isDay ? "☀️" : "🌙", label: "Despejado" };
  if (code <= 3) return { icon: isDay ? "⛅" : "☁️", label: "Parcialmente nublado" };
  if (code <= 48) return { icon: "🌫️", label: "Niebla" };
  if (code <= 67) return { icon: "🌧️", label: "Lluvia" };
  if (code <= 77) return { icon: "❄️", label: "Nieve" };
  if (code <= 82) return { icon: "🌦️", label: "Chubascos" };
  return { icon: "⛈️", label: "Tormenta" };
}

export interface ShelfItem {
  path: string;
  name: string;
  isDir: boolean;
  icon: string | null;
}

/** Lista de "Archivos" y arrastrar/soltar sobre el Island. */
export function useShelf() {
  const [items, setItems] = useState<ShelfItem[]>([]);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    invoke<ShelfItem[]>("get_shelf").then(setItems).catch(() => {});
  }, []);
  useTauriEvent<ShelfItem[]>("shelf-changed", setItems);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let disposed = false;
    getCurrentWebview()
      .onDragDropEvent((e) => {
        const p = e.payload;
        if (p.type === "enter" || p.type === "over") setDragging(true);
        else if (p.type === "leave") setDragging(false);
        else if (p.type === "drop") {
          setDragging(false);
          if (p.paths.length) invoke("add_to_shelf", { paths: p.paths }).catch(() => {});
        }
      })
      .then((fn) => (disposed ? fn() : (unlisten = fn)))
      .catch(() => {});
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  return { items, dragging };
}
