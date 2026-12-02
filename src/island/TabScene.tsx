import type { MediaState } from "../shared/types";
import type { Pomodoro } from "./usePomodoro";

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
  if (tab === "now") {
    return (
      <div className="scene scene-music" aria-hidden="true">
        {media?.artwork ? (
          <img key={media.artwork.slice(-48)} className="scene-art" src={media.artwork} alt="" />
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
