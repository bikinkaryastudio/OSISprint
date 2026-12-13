import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "./ui.jsx";

/**
 * Tur panduan sederhana: sorot satu elemen, tampilkan kartu penjelasan.
 * Langkah tanpa elemen yang cocok tetap tampil di tengah layar.
 */
export default function Tour({ steps, onClose }) {
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState(null);

  const step = steps[index];

  useEffect(() => {
    if (!step) return;
    let alive = true;

    const measure = () => {
      if (!alive) return;
      const el =
        document.querySelector(step.selector) ||
        (step.fallback ? document.querySelector(step.fallback) : null);
      if (!el) {
        setRect(null);
        return;
      }
      const r = el.getBoundingClientRect();
      setRect({
        top: r.top,
        left: r.left,
        width: r.width,
        height: r.height,
      });
    };

    measure();
    const el =
      document.querySelector(step.selector) ||
      (step.fallback ? document.querySelector(step.fallback) : null);
    el?.scrollIntoView({ block: "center", behavior: "smooth" });

    const late = setTimeout(measure, 350);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);

    return () => {
      alive = false;
      clearTimeout(late);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [step]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
      if (e.key === "Enter")
        setIndex((i) => (i + 1 < steps.length ? i + 1 : (onClose(), i)));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [steps.length, onClose]);

  if (!step) return null;

  const last = index + 1 >= steps.length;
  const pad = 8;
  const spot = rect
    ? {
        top: Math.max(0, rect.top - pad),
        left: Math.max(0, rect.left - pad),
        width: rect.width + pad * 2,
        height: rect.height + pad * 2,
      }
    : null;

  const cardW = 330;
  const below = spot ? spot.top + spot.height + 200 < window.innerHeight : false;
  const cardStyle = spot
    ? {
        width: cardW,
        left: Math.min(
          Math.max(12, spot.left + spot.width / 2 - cardW / 2),
          window.innerWidth - cardW - 12
        ),
        top: below
          ? spot.top + spot.height + 14
          : Math.max(12, spot.top - 196),
      }
    : { width: cardW, left: "50%", top: "50%", transform: "translate(-50%,-50%)" };

  return createPortal(
    <div className="tour-root" role="dialog" aria-modal="true" aria-label="Panduan penggunaan">
      {spot ? (
        <div className="tour-spot" style={spot} />
      ) : (
        <div className="tour-dim" />
      )}

      <div className="tour-card" style={cardStyle}>
        <span className="tour-step">
          Langkah {index + 1} dari {steps.length}
        </span>
        <h3>{step.title}</h3>
        <p>{step.text}</p>
        <div className="tour-actions">
          <Button variant="plain" size="sm" onClick={onClose}>
            Lewati
          </Button>
          <Button
            size="sm"
            onClick={() => (last ? onClose() : setIndex((i) => i + 1))}
          >
            {last ? "Paham, Mulai!" : "Lanjut"}
          </Button>
        </div>
      </div>
    </div>,
    document.body
  );
}
