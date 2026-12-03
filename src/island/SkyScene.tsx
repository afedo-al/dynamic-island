import { useMemo } from "react";
import type { Weather } from "./useIslandData";

/**
 * Cielo vivo detrás de la pestaña "Hoy": el color depende de la hora
 * (amanecer, día, atardecer, noche) y encima se dibuja el tiempo real:
 * estrellas, sol, nubes, lluvia o nieve.
 */

type Sky = "night" | "dawn" | "day" | "dusk";
type Layer = "clear" | "clouds" | "rain" | "snow" | "storm" | "fog";

function skyFor(hour: number): Sky {
  if (hour >= 5 && hour < 7.5) return "dawn";
  if (hour >= 7.5 && hour < 17.5) return "day";
  if (hour >= 17.5 && hour < 20) return "dusk";
  return "night";
}

function layerFor(code: number | undefined): Layer {
  if (code === undefined || code === 0) return "clear";
  if (code <= 3) return "clouds";
  if (code <= 48) return "fog";
  if (code <= 67 || (code >= 80 && code <= 82)) return "rain";
  if (code <= 77 || code === 85 || code === 86) return "snow";
  return "storm";
}

/** Números pseudoaleatorios estables (mismas estrellas en cada render). */
function seeded(n: number, seed: number) {
  let s = seed;
  return Array.from({ length: n }, () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  });
}

export function SkyScene({ now, weather }: { now: Date; weather: Weather | null }) {
  const hour = now.getHours() + now.getMinutes() / 60;
  const sky = skyFor(hour);
  const layer = layerFor(weather?.code);
  const isNight = sky === "night";

  const stars = useMemo(() => {
    const r = seeded(60, 7);
    return Array.from({ length: 20 }, (_, i) => ({
      left: r[i * 3] * 100,
      top: r[i * 3 + 1] * 70,
      size: 1 + r[i * 3 + 2] * 1.8,
      delay: r[i * 3 + 2] * 4,
    }));
  }, []);
  const drops = useMemo(() => {
    const r = seeded(80, 3);
    return Array.from({ length: 26 }, (_, i) => ({
      left: r[i * 3] * 100,
      delay: r[i * 3 + 1] * 1.2,
      dur: 0.6 + r[i * 3 + 2] * 0.5,
    }));
  }, []);

  return (
    <div className={`sky sky-${sky} wx-${layer}`} aria-hidden="true">
      {/* Astro: sol de día, luna de noche (solo si se ve algo de cielo). */}
      {(layer === "clear" || layer === "clouds") &&
        (isNight ? <span className="sky-moon" /> : <span className="sky-sun" />)}

      {isNight &&
        (layer === "clear" || layer === "clouds") &&
        stars.map((s, i) => (
          <i
            key={i}
            className="star"
            style={{
              left: `${s.left}%`,
              top: `${s.top}%`,
              width: s.size,
              height: s.size,
              animationDelay: `${s.delay}s`,
            }}
          />
        ))}

      {(layer === "clouds" || layer === "rain" || layer === "storm" || layer === "snow") && (
        <>
          <span className="cloud c1" />
          <span className="cloud c2" />
          <span className="cloud c3" />
        </>
      )}

      {layer === "fog" && (
        <>
          <span className="fog f1" />
          <span className="fog f2" />
        </>
      )}

      {(layer === "rain" || layer === "storm") &&
        drops.map((d, i) => (
          <i
            key={i}
            className="drop"
            style={{ left: `${d.left}%`, animationDelay: `${d.delay}s`, animationDuration: `${d.dur}s` }}
          />
        ))}

      {layer === "snow" &&
        drops.map((d, i) => (
          <i
            key={i}
            className="flake"
            style={{ left: `${d.left}%`, animationDelay: `${d.delay * 3}s`, animationDuration: `${3 + d.dur * 4}s` }}
          />
        ))}

      {layer === "storm" && <span className="flash" />}

      {/* Velo para que el texto siempre se lea. */}
      <span className="sky-veil" />
    </div>
  );
}
