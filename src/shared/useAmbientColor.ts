import { useEffect, useState } from "react";

const cache = new Map<string, string>();

/**
 * Color dominante "vivo" de una imagen (carátula). Promedia los píxeles dando
 * más peso a los saturados, para que el brillo no salga gris en portadas oscuras.
 */
export function useAmbientColor(src: string | null | undefined, fallback = "#6e8bff"): string {
  const [color, setColor] = useState(() => (src && cache.get(src)) || fallback);

  useEffect(() => {
    if (!src) {
      setColor(fallback);
      return;
    }
    const hit = cache.get(src);
    if (hit) {
      setColor(hit);
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      const size = 24;
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = size;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, size, size);
      const { data } = ctx.getImageData(0, 0, size, size);
      let r = 0,
        g = 0,
        b = 0,
        total = 0;
      for (let i = 0; i < data.length; i += 4) {
        const [pr, pg, pb] = [data[i], data[i + 1], data[i + 2]];
        const max = Math.max(pr, pg, pb);
        const min = Math.min(pr, pg, pb);
        const weight = 0.05 + ((max - min) / 255) ** 2 * (max / 255);
        r += pr * weight;
        g += pg * weight;
        b += pb * weight;
        total += weight;
      }
      // Aclarar un poco para que brille sobre negro.
      const lift = (v: number) => Math.round(Math.min(255, (v / total) * 1.25 + 30));
      const result = `rgb(${lift(r)} ${lift(g)} ${lift(b)})`;
      cache.set(src, result);
      setColor(result);
    };
    img.src = src;
    return () => {
      cancelled = true;
    };
  }, [src, fallback]);

  return color;
}
