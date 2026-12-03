import { useRef } from "react";
import { AnimatePresence, motion } from "motion/react";
import { invoke } from "@tauri-apps/api/core";
import type { ShelfItem } from "../useIslandData";

const spring = { type: "spring", stiffness: 420, damping: 32 } as const;

/** Archivos soltados en el Island, para abrirlos o encontrarlos rápido. */
export function FilesPanel({ items, dragging }: { items: ShelfItem[]; dragging: boolean }) {
  const drag = useRef<{ x: number; y: number; started: boolean } | null>(null);

  if (dragging || items.length === 0) {
    return (
      <div className={`dropzone ${dragging ? "active" : ""}`}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 4v11m0 0-4-4m4 4 4-4M5 17v2a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-2" />
        </svg>
        <span>{dragging ? "Suelta para guardar aquí" : "Arrastra archivos al Island para tenerlos a mano"}</span>
      </div>
    );
  }

  return (
    <div className="files">
      <ul className="file-grid">
        <AnimatePresence initial={false}>
          {items.map((f) => (
            <motion.li
              key={f.path}
              layout
              initial={{ opacity: 0, scale: 0.7 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.7 }}
              transition={spring}
            >
              <button
                type="button"
                className="file"
                title={`${f.path}\nClic: abrir · Arrastrar: llevar a otra app · Clic derecho: mostrar en carpeta`}
                onPointerDown={(e) => {
                  drag.current = { x: e.clientX, y: e.clientY, started: false };
                }}
                onPointerMove={(e) => {
                  // Al mover con el botón pulsado, Windows toma el control del arrastre.
                  const d = drag.current;
                  if (!d || d.started || e.buttons !== 1) return;
                  if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6) {
                    d.started = true;
                    invoke("drag_shelf_item", { path: f.path }).catch(() => {});
                  }
                }}
                onClick={() => {
                  if (drag.current?.started) return;
                  invoke("open_shelf_item", { path: f.path }).catch(() => {});
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  invoke("reveal_shelf_item", { path: f.path }).catch(() => {});
                }}
              >
                {f.icon ? <img src={f.icon} alt="" /> : <span className="file-fallback">{f.isDir ? "📁" : "📄"}</span>}
                <span className="file-name">{f.name}</span>
              </button>
              <button
                type="button"
                className="file-remove"
                aria-label={`Quitar ${f.name}`}
                onClick={() => invoke("remove_from_shelf", { path: f.path }).catch(() => {})}
              >
                ×
              </button>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
      <button type="button" className="files-clear" onClick={() => invoke("clear_shelf").catch(() => {})}>
        Vaciar
      </button>
    </div>
  );
}
