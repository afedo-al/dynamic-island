import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import { invoke } from "@tauri-apps/api/core";
import type { WindowInfo } from "../shared/types";
import { useTauriEvent } from "../shared/useTauriEvent";

interface Group {
  key: string;
  name: string;
  icon: string | null;
  windows: WindowInfo[];
}

const spring = { type: "spring", stiffness: 500, damping: 28 } as const;

/** Agrupa por ejecutable y mantiene un orden estable (el de aparición). */
function useGroups(windows: WindowInfo[]): Group[] {
  const order = useRef<string[]>([]);
  return useMemo(() => {
    const map = new Map<string, Group>();
    for (const w of windows) {
      const key = w.exe || `hwnd:${w.hwnd}`;
      const g = map.get(key);
      if (g) {
        g.windows.push(w);
        g.icon ??= w.icon;
      } else {
        map.set(key, { key, name: w.appName || w.title, icon: w.icon, windows: [w] });
      }
    }
    order.current = [
      ...order.current.filter((k) => map.has(k)),
      ...[...map.keys()].filter((k) => !order.current.includes(k)),
    ];
    return order.current.map((k) => map.get(k)!);
  }, [windows]);
}

export function Dock() {
  const [windows, setWindows] = useState<WindowInfo[]>([]);

  useEffect(() => {
    invoke<WindowInfo[]>("list_windows").then(setWindows).catch(() => {});
  }, []);
  useTauriEvent<WindowInfo[]>("windows-changed", setWindows);

  const groups = useGroups(windows);

  return (
    <div className="dock-stage">
      <motion.div className="dock" layout transition={spring}>
        <StartButton />
        <span className="separator" />
        <AnimatePresence initial={false}>
          {groups.map((g) => (
            <DockItem key={g.key} group={g} />
          ))}
        </AnimatePresence>
      </motion.div>
    </div>
  );
}

/** Sin la barra nativa no hay botón de Inicio: este lo reemplaza. */
function StartButton() {
  return (
    <motion.button
      className="item start"
      title="Inicio"
      aria-label="Abrir menú Inicio"
      onClick={() => invoke("open_start_menu").catch(() => {})}
      whileHover={{ scale: 1.12 }}
      whileTap={{ scale: 0.9 }}
      transition={spring}
    >
      <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
        <rect x="1" y="1" width="9.4" height="9.4" rx="1.6" />
        <rect x="11.6" y="1" width="9.4" height="9.4" rx="1.6" />
        <rect x="1" y="11.6" width="9.4" height="9.4" rx="1.6" />
        <rect x="11.6" y="11.6" width="9.4" height="9.4" rx="1.6" />
      </svg>
    </motion.button>
  );
}

function DockItem({ group }: { group: Group }) {
  const active = group.windows.some((w) => w.active);

  const onClick = () => {
    const ws = group.windows;
    // Varias ventanas de la misma app: el clic va rotando entre ellas.
    const current = ws.findIndex((w) => w.active);
    const target = ws.length > 1 && current >= 0 ? ws[(current + 1) % ws.length] : ws[0];
    invoke("activate_window", { hwnd: target.hwnd }).catch(() => {});
  };

  // Clic central = cerrar, como en la barra nativa.
  const onAuxClick = (e: MouseEvent) => {
    if (e.button === 1) {
      const target = group.windows.find((w) => w.active) ?? group.windows[0];
      invoke("close_window", { hwnd: target.hwnd }).catch(() => {});
    }
  };

  const tooltip =
    group.windows.length === 1
      ? group.windows[0].title
      : `${group.name} · ${group.windows.length} ventanas`;

  return (
    <motion.button
      layout
      className="item"
      title={tooltip}
      onClick={onClick}
      onAuxClick={onAuxClick}
      onMouseDown={(e) => e.button === 1 && e.preventDefault()}
      initial={{ opacity: 0, scale: 0.4 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.4 }}
      whileHover={{ scale: 1.18, y: -4 }}
      whileTap={{ scale: 0.9 }}
      transition={spring}
    >
      {group.icon ? (
        <img src={group.icon} alt="" draggable={false} />
      ) : (
        <span className="fallback">{group.name.charAt(0).toUpperCase()}</span>
      )}
      <span className="dots">
        {group.windows.slice(0, 3).map((w) => (
          <motion.span
            key={w.hwnd}
            className="dot"
            animate={{ width: active && w.active ? 12 : 4, opacity: w.minimized ? 0.4 : 1 }}
            transition={spring}
          />
        ))}
      </span>
    </motion.button>
  );
}
