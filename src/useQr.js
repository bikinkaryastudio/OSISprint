import { useEffect, useState } from "react";
import QRCode from "qrcode";

/**
 * Render sebuah teks menjadi data URL PNG QR code di sisi klien.
 */
export function useQrDataUrl(text, size = 900) {
  const [dataUrl, setDataUrl] = useState("");

  useEffect(() => {
    let alive = true;
    if (!text) return;
    QRCode.toDataURL(text, {
      width: size,
      margin: 1,
      errorCorrectionLevel: "M",
      color: { dark: "#101114ff", light: "#ffffffff" },
    })
      .then((url) => {
        if (alive) setDataUrl(url);
      })
      .catch(() => {
        if (alive) setDataUrl("");
      });
    return () => {
      alive = false;
    };
  }, [text, size]);

  return dataUrl;
}

export function downloadDataUrl(dataUrl, filename) {
  if (!dataUrl) return false;
  const a = document.createElement("a");
  a.href = dataUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  return true;
}
