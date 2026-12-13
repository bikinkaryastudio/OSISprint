import React, { useCallback, useEffect, useRef, useState } from "react";

/* --------------------------------------------------------------- primitives */
export function Card({ children, className = "", pad = true, ...rest }) {
  return (
    <div className={`glass ${pad ? "card-pad" : ""} ${className}`} {...rest}>
      {children}
    </div>
  );
}

export function Button({
  variant = "primary",
  size = "md",
  children,
  className = "",
  loading = false,
  ...rest
}) {
  return (
    <button
      className={`btn btn-${variant} btn-${size} ${className}`}
      disabled={loading || rest.disabled}
      {...rest}
    >
      {loading ? <span className="spinner" aria-hidden /> : null}
      {children}
    </button>
  );
}

export function Badge({ tone = "wait", children }) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}

export function Field({ label, hint, children, tight = false }) {
  return (
    <div className={`field ${tight ? "field-tight" : ""}`}>
      {label ? <span className="field-label">{label}</span> : null}
      {children}
      {hint ? <span className="field-hint">{hint}</span> : null}
    </div>
  );
}

export function Progress({ percent, tone = "safe", slim = false }) {
  return (
    <div className={`progress ${slim ? "progress-slim" : ""}`}>
      <span
        className={`progress-fill fill-${tone}`}
        style={{ width: `${Math.min(100, Math.max(0, percent))}%` }}
      />
    </div>
  );
}

export function SectionTitle({ title, desc, right }) {
  return (
    <div className="section-title">
      <div>
        <h2>{title}</h2>
        {desc ? <p>{desc}</p> : null}
      </div>
      {right ? <div className="section-title-right">{right}</div> : null}
    </div>
  );
}

export function Empty({ icon = "◌", title, desc }) {
  return (
    <div className="empty">
      <div className="empty-icon" aria-hidden>
        {icon}
      </div>
      <strong>{title}</strong>
      {desc ? <p>{desc}</p> : null}
    </div>
  );
}

export function Notice({ tone = "info", children }) {
  return <div className={`notice notice-${tone}`}>{children}</div>;
}

/* ------------------------------------------------------------------- toast */
let toastSeq = 0;

export function useToasts() {
  const [toasts, setToasts] = useState([]);

  const push = useCallback((message, tone = "info") => {
    const id = ++toastSeq;
    setToasts((t) => [...t, { id, message, tone }]);
    setTimeout(() => {
      setToasts((t) => t.filter((x) => x.id !== id));
    }, 4200);
  }, []);

  const node = (
    <div className="toast-stack" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast-${t.tone}`}>
          {t.message}
        </div>
      ))}
    </div>
  );

  return { push, node };
}

/* ------------------------------------------------------------------ chime */
export function useChime() {
  const ctxRef = useRef(null);

  const ensureCtx = () => {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!ctxRef.current) ctxRef.current = new AC();
    if (ctxRef.current.state === "suspended") ctxRef.current.resume().catch(() => {});
    return ctxRef.current;
  };

  useEffect(() => {
    const unlock = () => ensureCtx();
    window.addEventListener("pointerdown", unlock, { once: true });
    window.addEventListener("keydown", unlock, { once: true });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  return useCallback(() => {
    const ctx = ensureCtx();
    if (!ctx) return;
    const notes = [
      { f: 880, t: 0 },
      { f: 1174.66, t: 0.13 },
    ];
    for (const { f, t } of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = f;
      const start = ctx.currentTime + t;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.16, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.42);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.45);
    }
  }, []);
}
