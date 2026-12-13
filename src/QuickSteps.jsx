import React from "react";

/** Panduan singkat 3 langkah yang selalu terlihat di atas form. */
export default function QuickSteps({ title, steps }) {
  return (
    <div className="quick-steps">
      <strong className="qs-title">{title}</strong>
      <ol className="qs-list">
        {steps.map((s, i) => (
          <li key={i} className="qs-item">
            <span className="qs-num" aria-hidden>
              {i + 1}
            </span>
            <span>{s}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
