import React, { useEffect, useMemo, useState } from "react";
import { useLive } from "./useLive.js";
import { useToasts } from "./ui.jsx";
import Pemohon from "./Pemohon.jsx";
import Admin from "./Admin.jsx";
import ReportIssue from "./ReportIssue.jsx";
import { resolveRoute } from "./hostRouting.js";

export default function App() {
  const { state, offline } = useLive();
  const { push, node } = useToasts();
  const [reportOpen, setReportOpen] = useState(false);

  // Routing berbasis hostname (subdomain admin vs pemohon) + fallback path.
  const route = useMemo(
    () => resolveRoute(window.location.pathname, window.location.hostname),
    []
  );
  const isAdmin = route.page === "admin";

  // Subdomain pemohon tidak boleh membuka /admin: bersihkan URL ke "/".
  useEffect(() => {
    if (!route.redirect) return;
    if (window.location.pathname === route.redirect) return;
    window.history.replaceState(null, "", `${route.redirect}${window.location.search}`);
  }, [route.redirect]);

  return (
    <div className={`app ${isAdmin ? "app-admin" : "app-pemohon"}`}>
      <div className="bg-orb orb-a" />
      <div className="bg-orb orb-b" />
      <div className="bg-orb orb-c" />

      <main className="main">
        {!state ? (
          <div className="loading-card">
            <span className="spinner dark" />
            <p>Memuat data…</p>
          </div>
        ) : isAdmin ? (
          <Admin state={state} toast={push} />
        ) : (
          <Pemohon state={state} toast={push} />
        )}
      </main>

      <footer className="footer">
        <span>
          © 2026 OSIS PrintHub • Dikembangkan oleh Bikin Karya Studio &amp;
          IMAJEFLIX
        </span>
        <span className="footer-sep">•</span>
        <button
          type="button"
          className="footer-link"
          onClick={() => setReportOpen(true)}
        >
          Laporkan Kendala Teknis
        </button>
        <span className="footer-sep">•</span>
        <span className={offline ? "footer-warn" : ""}>
          {offline ? "Menyambung ulang…" : "Tersinkron otomatis"}
        </span>
      </footer>

      {reportOpen ? (
        <ReportIssue onClose={() => setReportOpen(false)} />
      ) : null}

      {node}
    </div>
  );
}
