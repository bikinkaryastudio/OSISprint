/**
 * Routing berbasis hostname.
 *
 * - Host admin (diawali "admin-" atau mengandung "admin"), mis.
 *   admin-printerosis.galleryarkan.my.id → halaman admin di "/".
 * - Host pemohon (mis. printerosis.galleryarkan.my.id) → form pengajuan di "/",
 *   dan "/admin" diblokir/dialihkan ke "/".
 * - Preview/localhost (*.freebuff.app, *.freebuff.site, *.agent37.app, localhost)
 *   tetap memakai routing path: "/" pemohon, "/admin" admin.
 */

const PREVIEW_SUFFIXES = [".freebuff.app", ".freebuff.site", ".agent37.app"];

export function isPreviewHost(hostname) {
  const host = String(hostname || "").toLowerCase();
  if (!host) return true;
  if (host === "localhost" || host.endsWith(".localhost")) return true;
  if (host === "127.0.0.1" || host === "0.0.0.0" || host === "[::1]") return true;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return true;
  return PREVIEW_SUFFIXES.some((suffix) => host.endsWith(suffix));
}

/** True bila hostname adalah subdomain admin (bukan preview/localhost). */
export function isAdminHost(hostname) {
  const host = String(hostname || "").toLowerCase();
  if (isPreviewHost(host)) return false;
  const first = host.split(".")[0];
  return first.startsWith("admin-") || first.includes("admin");
}

/**
 * Tentukan halaman yang dirender.
 * @returns {{ page: "admin" | "pemohon", redirect: string | null, reason: string }}
 */
export function resolveRoute(pathname, hostname) {
  const host = String(hostname || "").toLowerCase();
  const path = String(pathname || "/").replace(/\/+$/, "") || "/";

  if (isPreviewHost(host)) {
    return {
      page: path === "/admin" ? "admin" : "pemohon",
      redirect: null,
      reason: "preview",
    };
  }

  if (isAdminHost(host)) {
    return { page: "admin", redirect: null, reason: "admin-host" };
  }

  if (path === "/admin") {
    return { page: "pemohon", redirect: "/", reason: "admin-path-blocked" };
  }

  return { page: "pemohon", redirect: null, reason: "pemohon-host" };
}

/**
 * Domain resmi halaman pemohon. QR Meja & Poster A4 harus selalu memakai
 * domain ini, bukan URL preview (freebuff.site / agent37.app / localhost),
 * supaya QR yang sudah dicetak tetap membuka form pengajuan yang benar.
 */
export const PEMOHON_ORIGIN = "https://printerosis.galleryarkan.my.id";

/**
 * Origin halaman pemohon untuk QR Meja & Poster A4.
 * Nilainya konstan: selalu domain resmi, dari host mana pun admin dibuka.
 */
export function pemohonOrigin() {
  return PEMOHON_ORIGIN;
}
