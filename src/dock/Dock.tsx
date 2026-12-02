import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useSpring,
  useTransform,
  type MotionValue,
} from "motion/react";
import { invoke } from "@tauri-apps/api/core";
import { Menu } from "@tauri-apps/api/menu";
import type { PinnedApp, WindowInfo } from "../shared/types";
import { useTauriEvent } from "../shared/useTauriEvent";

/** Una entrada del dock: app anclada, abierta, o ambas. */
interface Item {
  key: string;
  name: string;
  path: string;
  icon: string | null;
  pinned: boolean;
  windows: WindowInfo[];
}

const BASE = 44;
const MAX = 58;
const RANGE = 150;
const spring = { type: "spring", stiffness: 500, damping: 30 } as const;

const keyOf = (path: string) => path.toLowerCase();
const isUwpHost = (path: string) => /applicationframehost\.exe$/i.test(path);

function usePinned() {
  const [pinned, setPinned] = useState<PinnedApp[]>([]);
  useEffect(() => {
    invoke<PinnedApp[]>("get_pinned").then(setPinned).catch(() => {});
  }, []);
  const save = useCallback((next: PinnedApp[]) => {
    setPinned(next);
    invoke("set_pinned", { list: next.map(({ path, name }) => ({ path, name })) }).catch(() => {});
  }, []);
  return [pinned, save] as const;
}

/** Ancladas primero (en su orden), luego las abiertas en orden de aparición. */
function useItems(windows: WindowInfo[], pinned: PinnedApp[]): Item[] {
  const order = useRef<string[]>([]);
  return useMemo(() => {
    const running = new Map<string, Item>();
    for (const w of windows) {
      const key = w.exe && !isUwpHost(w.exe) ? keyOf(w.exe) : `hwnd:${w.hwnd}`;
      const item = running.get(key);
      if (item) {
        item.windows.push(w);
        item.icon ??= w.icon;
      } else {
        running.set(key, { key, name: w.appName || w.title, path: w.exe, icon: w.icon, pinned: false, windows: [w] });
      }
    }
    const pinnedItems: Item[] = pinned.map((p) => {
      const r = running.get(keyOf(p.path));
      running.delete(keyOf(p.path));
      return { key: keyOf(p.path), name: p.name, path: p.path, icon: r?.icon ?? p.icon, pinned: true, windows: r?.windows ?? [] };
    });
    order.current = [
      ...order.current.filter((k) => running.has(k)),
      ...[...running.keys()].filter((k) => !order.current.includes(k)),
    ];
    return [...pinnedItems, ...order.current.map((k) => running.get(k)!)];
  }, [windows, pinned]);
}

export function Dock() {
  const [windows, setWindows] = useState<WindowInfo[]>([]);
  const [pinned, savePinned] = usePinned();
  const mouseX = useMotionValue(Infinity);

  useEffect(() => {
    invoke<WindowInfo[]>("list_windows").then(setWindows).catch(() => {});
  }, []);
  useTauriEvent<WindowInfo[]>("windows-changed", setWindows);

  const items = useItems(windows, pinned);
  const firstUnpinned = items.findIndex((i) => !i.pinned);

  const togglePin = (item: Item) => {
    if (item.pinned) savePinned(pinned.filter((p) => keyOf(p.path) !== item.key));
    else savePinned([...pinned, { path: item.path, name: item.name, icon: item.icon }]);
  };

  return (
    <div className="dock-stage">
      <motion.div
        className="dock shine"
        layout
        transition={spring}
        onMouseMove={(e) => mouseX.set(e.clientX)}
        onMouseLeave={() => mouseX.set(Infinity)}
      >
        <StartButton mouseX={mouseX} />
        <span className="separator" />
        <AnimatePresence initial={false}>
          {items.map((item, i) => [
            i === firstUnpinned && firstUnpinned > 0 && <motion.span layout key="sep-pinned" className="separator" />,
            <DockItem key={item.key} item={item} mouseX={mouseX} onTogglePin={() => togglePin(item)} />,
          ])}
        </AnimatePresence>
      </motion.div>
    </div>
  );
}

/** Tamaño según la distancia del cursor (magnificación tipo macOS). */
function useMagnify(mouseX: MotionValue<number>) {
  const ref = useRef<HTMLButtonElement>(null);
  const distance = useTransform(mouseX, (x) => {
    const rect = ref.current?.getBoundingClientRect();
    return rect ? x - (rect.left + rect.width / 2) : Infinity;
  });
  const target = useTransform(distance, [-RANGE, 0, RANGE], [BASE, MAX, BASE], { clamp: true });
  const size = useSpring(target, { stiffness: 420, damping: 28, mass: 0.4 });
  return { ref, size };
}

/** Sin la barra nativa no hay botón de Inicio: este lo reemplaza. */
function StartButton({ mouseX }: { mouseX: MotionValue<number> }) {
  const { ref, size } = useMagnify(mouseX);
  return (
    <motion.button
      ref={ref}
      className="item start"
      title="Inicio"
      aria-label="Abrir menú Inicio"
      style={{ width: size, height: size }}
      onClick={() => invoke("open_start_menu").catch(() => {})}
      whileTap={{ scale: 0.88 }}
    >
      <svg viewBox="0 0 22 22" aria-hidden="true">
        <defs>
          <linearGradient id="start-g" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#7dd3fc" />
            <stop offset="1" stopColor="#6e8bff" />
          </linearGradient>
        </defs>
        <rect x="1" y="1" width="9.4" height="9.4" rx="2" />
        <rect x="11.6" y="1" width="9.4" height="9.4" rx="2" />
        <rect x="1" y="11.6" width="9.4" height="9.4" rx="2" />
        <rect x="11.6" y="11.6" width="9.4" height="9.4" rx="2" />
      </svg>
    </motion.button>
  );
}

function DockItem({ item, mouseX, onTogglePin }: { item: Item; mouseX: MotionValue<number>; onTogglePin: () => void }) {
  const { ref, size } = useMagnify(mouseX);
  const [bounce, setBounce] = useState(0);
  const running = item.windows.length > 0;
  const active = item.windows.some((w) => w.active);
  const canLaunch = !!item.path && !isUwpHost(item.path);

  const launch = () => {
    setBounce((b) => b + 1);
    invoke("launch_app", { path: item.path }).catch(() => {});
  };

  const onClick = () => {
    if (!running) return launch();
    const ws = item.windows;
    // Varias ventanas de la misma app: el clic va rotando entre ellas.
    const current = ws.findIndex((w) => w.active);
    const target = ws.length > 1 && current >= 0 ? ws[(current + 1) % ws.length] : ws[0];
    invoke("activate_window", { hwnd: target.hwnd }).catch(() => {});
  };

  const closeAll = () => item.windows.forEach((w) => invoke("close_window", { hwnd: w.hwnd }).catch(() => {}));

  // Clic central = cerrar la ventana activa de la app (o abrir otra si no hay).
  const onAuxClick = (e: MouseEvent) => {
    if (e.button !== 1) return;
    if (running) {
      const target = item.windows.find((w) => w.active) ?? item.windows[0];
      invoke("close_window", { hwnd: target.hwnd }).catch(() => {});
    } else if (canLaunch) launch();
  };

  // Menú contextual nativo: se dibuja fuera de la ventana, así no lo recorta el dock.
  const onContextMenu = async (e: MouseEvent) => {
    e.preventDefault();
    const entries = [
      ...item.windows.slice(0, 8).map((w) => ({
        id: `win-${w.hwnd}`,
        text: w.title.length > 48 ? `${w.title.slice(0, 47)}…` : w.title,
        action: () => invoke("activate_window", { hwnd: w.hwnd }).catch(() => {}),
      })),
      ...(running ? [{ item: "Separator" as const }] : []),
      ...(canLaunch
        ? [
            { id: "new", text: running ? "Abrir otra ventana" : `Abrir ${item.name}`, action: launch },
            { id: "pin", text: item.pinned ? "Desanclar del dock" : "Anclar al dock", action: onTogglePin },
          ]
        : []),
      ...(running
        ? [{ id: "close", text: item.windows.length > 1 ? "Cerrar todas las ventanas" : "Cerrar ventana", action: closeAll }]
        : []),
    ];
    const menu = await Menu.new({ items: entries });
    await menu.popup();
  };

  const tooltip = item.windows.length === 1 ? item.windows[0].title : item.windows.length > 1 ? `${item.name} · ${item.windows.length} ventanas` : item.name;

  return (
    <motion.button
      ref={ref}
      layout
      className={`item ${active ? "active" : ""}`}
      title={tooltip}
      onClick={onClick}
      onAuxClick={onAuxClick}
      onContextMenu={onContextMenu}
      onMouseDown={(e) => e.button === 1 && e.preventDefault()}
      style={{ width: size, height: size }}
      initial={{ opacity: 0, scale: 0.3, y: 12 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.3, y: 12 }}
      whileTap={{ scale: 0.88 }}
      transition={spring}
    >
      <motion.span
        key={bounce}
        className="item-icon"
        animate={bounce ? { y: [0, -14, 0, -6, 0] } : undefined}
        transition={{ duration: 0.7, ease: "easeOut" }}
      >
        {item.icon ? (
          <img src={item.icon} alt="" draggable={false} />
        ) : (
          <span className="fallback">{item.name.charAt(0).toUpperCase()}</span>
        )}
      </motion.span>
      <span className="dots">
        {item.windows.slice(0, 3).map((w) => (
          <motion.span
            key={w.hwnd}
            className={`dot ${w.active ? "on" : ""}`}
            initial={{ width: 0, opacity: 0 }}
            animate={{ width: w.active ? 14 : 4, opacity: w.minimized ? 0.35 : 1 }}
            transition={spring}
          />
        ))}
      </span>
    </motion.button>
  );
}
