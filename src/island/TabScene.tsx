import { useEffect, useState } from "react";
import type { MediaState } from "../shared/types";
import type { Pomodoro } from "./usePomodoro";

const blurredCache = new Map<string, string>();

/**
 * Carátula ya desenfocada, como imagen pequeña. Desenfocarla con CSS en vivo
 * (y encima girándola) obligaba a la tarjeta gráfica a repetir el desenfoque
 * en cada fotograma; así se hace una sola vez por canción.
 */
function useBlurredArt(src: string | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(() => (src ? (blurredCache.get(src) ?? null) : null));
  useEffect(() => {
    if (!src) {
      setUrl(null);
      return;
    }
    const hit = blurredCache.get(src);
    if (hit) {
      setUrl(hit);
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      const SIZE = 128;
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = SIZE;
      const ctx = canvas.getContext("2d");
      if (!ctx || cancelled) return;
      ctx.filter = "blur(7px) saturate(1.6) brightness(0.75)";
      // Un poco más grande que el lienzo para que los bordes no se aclaren.
      ctx.drawImage(img, -16, -16, SIZE + 32, SIZE + 32);
      const out = canvas.toDataURL("image/jpeg", 0.85);
      if (blurredCache.size > 20) blurredCache.delete(blurredCache.keys().next().value!);
      blurredCache.set(src, out);
      setUrl(out);
    };
    img.src = src;
    return () => {
      cancelled = true;
    };
  }, [src]);
  return url;
}

/**
 * Fondo vivo de cada pestaña (la de "Hoy" es el cielo, en SkyScene):
 * - Música: la carátula enorme y desenfocada, con luces de su color.
 * - Agenda: atardecer; respira en naranja (enfoque) o verde (descanso).
 * - Archivos: cuadrícula de puntos con un foco; se ilumina al arrastrar.
 * - Control: auroras que ondulan despacio.
 */
export function TabScene({
  tab,
  media,
  pomodoro,
  dragging,
}: {
  tab: "now" | "calendar" | "files" | "control";
  media: MediaState | null;
  pomodoro: Pomodoro;
  dragging: boolean;
}) {
  const art = useBlurredArt(tab === "now" ? media?.artwork : null);

  if (tab === "now") {
    return (
      <div className="scene scene-music" aria-hidden="true">
        {art ? (
          <img key={art.slice(-48)} className="scene-art" src={art} alt="" />
        ) : (
          <span className="scene-fallback" />
        )}
        <span className="blob b1" />
        <span className="blob b2" />
        <span className="scene-veil" />
      </div>
    );
  }

  if (tab === "calendar") {
    const state = pomodoro.running ? pomodoro.phase : "idle";
    return (
      <div className={`scene scene-agenda pomo-${state}`} aria-hidden="true">
        <span className="blob b1" />
        <span className="blob b2" />
        <span className="pulse" />
        <span className="scene-veil" />
      </div>
    );
  }

  if (tab === "files") {
    return (
      <div className={`scene scene-files ${dragging ? "dragging" : ""}`} aria-hidden="true">
        <span className="dots" />
        <span className="spot" />
        <span className="scene-veil" />
      </div>
    );
  }

  return (
    <div className="scene scene-control" aria-hidden="true">
      <span className="aurora-band a1" />
      <span className="aurora-band a2" />
      <span className="aurora-band a3" />
      <span className="scene-veil" />
    </div>
  );
}
