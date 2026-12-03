import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { SystemStats } from "../shared/types";
import { useTauriEvent } from "../shared/useTauriEvent";

/** Batería, CPU, RAM y volumen (src-tauri/src/system.rs). */
export function useSystem(): SystemStats | null {
  const [stats, setStats] = useState<SystemStats | null>(null);
  useEffect(() => {
    invoke<SystemStats | null>("system_stats")
      .then((s) => s && setStats(s))
      .catch(() => {});
  }, []);
  useTauriEvent<SystemStats>("system-stats", setStats);
  return stats;
}
