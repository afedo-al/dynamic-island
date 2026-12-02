import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";

// Cada ventana de Tauri es una entrada HTML separada.
export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  // Vite no debe vigilar la carpeta de Rust (cargo ya recompila solo).
  server: { port: 1420, strictPort: true, watch: { ignored: ["**/src-tauri/**"] } },
  build: {
    target: "es2022",
    rollupOptions: {
      input: {
        island: resolve(import.meta.dirname, "index.html"),
        dock: resolve(import.meta.dirname, "dock.html"),
        preview: resolve(import.meta.dirname, "preview.html"),
        settings: resolve(import.meta.dirname, "settings.html"),
        welcome: resolve(import.meta.dirname, "welcome.html"),
      },
    },
  },
});
