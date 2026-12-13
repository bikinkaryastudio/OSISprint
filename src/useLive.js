import { useEffect, useState } from "react";
import { api } from "./api.js";

const POLL_MS = 4000;

/**
 * Sinkronisasi state lintas perangkat.
 * Worker tidak mempertahankan koneksi panjang, jadi state diambil berkala
 * (4 detik) — cukup untuk antrean & status cetak, dan hemat kuota.
 */
export function useLive() {
  const [state, setState] = useState(null);
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    let alive = true;
    let timer;

    const load = async () => {
      try {
        const next = await api.state();
        if (!alive) return;
        setState(next);
        setOffline(false);
      } catch {
        if (alive) setOffline(true);
      }
      if (alive) timer = setTimeout(load, POLL_MS);
    };

    load();

    const onVisible = () => {
      if (document.visibilityState === "visible" && alive) {
        clearTimeout(timer);
        load();
      }
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      alive = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  return { state, offline };
}
