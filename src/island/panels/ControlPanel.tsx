import { useCallback, useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { motion } from "motion/react";
import { invoke } from "@tauri-apps/api/core";
import type { Radios, SystemStats } from "../../shared/types";
import { useTauriEvent } from "../../shared/useTauriEvent";

const spring = { type: "spring", stiffness: 500, damping: 36 } as const;

/** Centro de control: volumen, WiFi, Bluetooth, batería, CPU y RAM. */
export function ControlPanel({ stats }: { stats: SystemStats | null }) {
  const [radios, setRadios] = useState<Radios | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const refresh = useCallback(() => {
    invoke<Radios>("get_radios")
      .then(setRadios)
      .catch(() => {});
  }, []);
  useEffect(refresh, [refresh]);

  const toggleRadio = async (kind: "wifi" | "bluetooth", current: boolean) => {
    setBusy(kind);
    setRadios((r) => (r ? { ...r, [kind]: !current } : r));
    await invoke("set_radio", { kind, on: !current }).catch(() => {});
    setBusy(null);
    refresh();
  };

  const battery = stats?.battery;

  return (
    <div className="control-panel">
      <VolumeSlider volume={stats?.volume ?? null} />
      <BrightnessSlider />

      <div className="tiles">
        <Tile
          label="Wi-Fi"
          state={radios?.wifi}
          busy={busy === "wifi"}
          onClick={() => radios?.wifi != null && toggleRadio("wifi", radios.wifi)}
          icon={
            <path d="M12 18.5a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3zM12 13a7 7 0 0 1 5 2.1l-1.4 1.4a5 5 0 0 0-7.2 0L7 15.1A7 7 0 0 1 12 13zm0-5a12 12 0 0 1 8.5 3.5l-1.4 1.4a10 10 0 0 0-14.2 0L3.5 11.5A12 12 0 0 1 12 8z" />
          }
        />
        <Tile
          label="Bluetooth"
          state={radios?.bluetooth}
          busy={busy === "bluetooth"}
          onClick={() => radios?.bluetooth != null && toggleRadio("bluetooth", radios.bluetooth)}
          icon={
            <path d="M11 2h1l5.5 5.5L13.4 12l4.1 4.5L12 22h-1v-7.6l-4.3 4.3-1.4-1.4L10.6 12 5.3 6.7l1.4-1.4L11 9.6zm2 2.4v5.2l2.6-2.6zm0 9.9v5.3l2.6-2.7z" />
          }
        />
        <div className={`tile static ${battery && battery.percent <= 20 && !battery.charging ? "low" : ""}`}>
          <BatteryIcon percent={battery?.percent ?? 100} charging={battery?.charging ?? true} />
          <span className="tile-label">{battery ? `${battery.percent}%` : "Corriente"}</span>
          <span className="tile-sub">{battery ? (battery.charging ? "Cargando" : "Batería") : "Sin batería"}</span>
        </div>
      </div>

      <div className="meters">
        <Meter label="CPU" value={stats?.cpu ?? 0} />
        <Meter label="RAM" value={stats?.ram ?? 0} />
      </div>
    </div>
  );
}

function Tile({
  label,
  state,
  busy,
  onClick,
  icon,
}: {
  label: string;
  state: boolean | null | undefined;
  busy: boolean;
  onClick: () => void;
  icon: ReactNode;
}) {
  const unavailable = state == null;
  return (
    <motion.button
      className={`tile ${state ? "on" : ""} ${busy ? "busy" : ""}`}
      disabled={unavailable}
      onClick={onClick}
      whileTap={{ scale: 0.94 }}
      transition={spring}
      aria-pressed={!!state}
    >
      <svg aria-hidden="true" viewBox="0 0 24 24" className="tile-icon">
        {icon}
      </svg>
      <span className="tile-label">{label}</span>
      <span className="tile-sub">{unavailable ? "No disponible" : state ? "Activado" : "Desactivado"}</span>
    </motion.button>
  );
}

/** Deslizador de volumen tipo iOS: se arrastra en toda la barra. */
/** Paso (en puntos de 0 a 100) que aplica una tecla sobre un deslizador; `null` si no es una de ellas. */
function keyStep(key: string): number | null {
  switch (key) {
    case "ArrowRight":
    case "ArrowUp":
      return 5;
    case "ArrowLeft":
    case "ArrowDown":
      return -5;
    case "PageUp":
      return 10;
    case "PageDown":
      return -10;
    case "Home":
      return -100;
    case "End":
      return 100;
    default:
      return null;
  }
}

function VolumeSlider({ volume }: { volume: SystemStats["volume"] }) {
  const [local, setLocal] = useState<number | null>(null);
  const [muted, setMuted] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const lastSent = useRef(0);

  useEffect(() => {
    if (volume) setMuted(volume.muted);
  }, [volume]);

  const level = local ?? volume?.level ?? 0;

  const update = (e: PointerEvent, final = false) => {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect) return;
    const v = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    setLocal(v);
    // Limitar a ~30 llamadas por segundo mientras se arrastra.
    if (final || Date.now() - lastSent.current > 33) {
      lastSent.current = Date.now();
      invoke("set_volume", { level: v }).catch(() => {});
    }
  };

  const toggleMute = () => {
    setMuted(!muted);
    invoke("set_mute", { muted: !muted }).catch(() => {});
  };

  return (
    <div className={`volume ${muted ? "muted" : ""}`}>
      <button
        type="button"
        className="volume-icon"
        aria-label={muted ? "Activar sonido" : "Silenciar"}
        onClick={toggleMute}
      >
        <svg aria-hidden="true" viewBox="0 0 24 24">
          <path d="M4 9h4l5-4v14l-5-4H4z" />
          {muted ? (
            <path d="M16 9l5 5m0-5l-5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" fill="none" />
          ) : (
            <path
              d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              fill="none"
              opacity={level > 0.5 ? 1 : 0.4}
            />
          )}
        </svg>
      </button>
      <div
        ref={ref}
        className="volume-track"
        role="slider"
        aria-label="Volumen"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(level * 100)}
        tabIndex={0}
        onKeyDown={(e) => {
          const step = keyStep(e.key);
          if (step === null) return;
          e.preventDefault();
          const v = Math.min(1, Math.max(0, level + step / 100));
          setLocal(v);
          invoke("set_volume", { level: v }).catch(() => {});
          window.setTimeout(() => setLocal(null), 2500);
        }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          update(e);
        }}
        onPointerMove={(e) => e.buttons === 1 && update(e)}
        onPointerUp={(e) => {
          update(e, true);
          window.setTimeout(() => setLocal(null), 2500);
        }}
      >
        <motion.div className="volume-fill" animate={{ width: `${level * 100}%` }} transition={spring} />
      </div>
      <span className="volume-value">{Math.round(level * 100)}</span>
    </div>
  );
}

/** Brillo de pantalla (integrada por WMI, externas por DDC/CI). Se oculta si no hay control. */
function BrightnessSlider() {
  const [level, setLevel] = useState<number | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const lastSent = useRef(0);

  useEffect(() => {
    const load = () => {
      if (!dragging.current)
        invoke<number | null>("get_brightness")
          .then(setLevel)
          .catch(() => {});
    };
    load();
    const t = window.setInterval(load, 1500);
    return () => window.clearInterval(t);
  }, []);
  useTauriEvent<number>("brightness-change", (b) => !dragging.current && setLevel(b));

  if (level === null) return null;

  const update = (e: PointerEvent, final = false) => {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect) return;
    const v = Math.round(Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)) * 100);
    setLevel(v);
    if (final || Date.now() - lastSent.current > 60) {
      lastSent.current = Date.now();
      invoke("set_brightness", { level: v }).catch(() => {});
    }
  };

  return (
    <div className="volume brightness">
      <span className="volume-icon" aria-hidden="true">
        <svg aria-hidden="true" viewBox="0 0 24 24">
          <circle cx="12" cy="12" r="4" />
          <path
            d="M12 2v2.5M12 19.5V22M4.2 4.2l1.8 1.8M18 18l1.8 1.8M2 12h2.5M19.5 12H22M4.2 19.8 6 18M18 6l1.8-1.8"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </svg>
      </span>
      <div
        ref={ref}
        className="volume-track"
        role="slider"
        aria-label="Brillo"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={level}
        tabIndex={0}
        onKeyDown={(e) => {
          const step = keyStep(e.key);
          if (step === null) return;
          e.preventDefault();
          const v = Math.min(100, Math.max(0, level + step));
          setLevel(v);
          invoke("set_brightness", { level: v }).catch(() => {});
        }}
        onPointerDown={(e) => {
          dragging.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          update(e);
        }}
        onPointerMove={(e) => e.buttons === 1 && update(e)}
        onPointerUp={(e) => {
          update(e, true);
          window.setTimeout(() => (dragging.current = false), 1200);
        }}
      >
        <motion.div className="volume-fill" animate={{ width: `${level}%` }} transition={spring} />
      </div>
      <span className="volume-value">{level}</span>
    </div>
  );
}

function Meter({ label, value }: { label: string; value: number }) {
  const tone = value > 85 ? "hot" : value > 60 ? "warm" : "";
  return (
    <div className={`meter ${tone}`}>
      <span className="meter-label">{label}</span>
      <div className="meter-track">
        <motion.div className="meter-fill" animate={{ width: `${value}%` }} transition={spring} />
      </div>
      <span className="meter-value">{value}%</span>
    </div>
  );
}

export function BatteryIcon({ percent, charging }: { percent: number; charging: boolean }) {
  const w = Math.max(1.5, (percent / 100) * 14);
  return (
    <svg viewBox="0 0 24 24" className="battery-icon" aria-hidden="true">
      <rect
        x="2"
        y="7"
        width="18"
        height="10"
        rx="3"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        opacity="0.6"
      />
      <rect x="21" y="10" width="1.8" height="4" rx="0.9" fill="currentColor" opacity="0.6" />
      <rect x="4" y="9" width={w} height="6" rx="1.6" className="battery-level" />
      {charging && <path d="M12.5 8.5 9 12.6h2.6l-1 3.2 3.6-4.2h-2.6z" fill="#fff" stroke="#000" strokeWidth="0.6" />}
    </svg>
  );
}
