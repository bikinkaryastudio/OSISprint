/**
 * Regenerasi seluruh ukuran ikon aplikasi dari satu file sumber.
 *
 * Contoh:
 *   node scripts/make-icons.mjs                          # pakai public/logo-osis.png
 *   node scripts/make-icons.mjs path/ke/gambar.png       # sumber lain
 *
 * Output (menimpa file lama):
 *   public/favicon-32.png, apple-touch-icon.png, icon-192.png,
 *   icon-512.png, icon-maskable-512.png
 */
import sharp from "sharp";
import fs from "node:fs/promises";
import path from "node:path";

const src = process.argv[2] || "public/logo-osis.png";
const out = "public";

await fs.access(src).catch(() => {
  console.error(`✗ Sumber tidak ditemukan: ${src}`);
  process.exit(1);
});

const isSvg = src.toLowerCase().endsWith(".svg");
const opts = isSvg ? { density: 512 } : {};

const sizes = [
  [32, "favicon-32.png"],
  [180, "apple-touch-icon.png"],
  [192, "icon-192.png"],
  [512, "icon-512.png"],
];

for (const [size, name] of sizes) {
  await sharp(src, opts)
    .resize(size, size, {
      fit: "contain",
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .png()
    .toFile(path.join(out, name));
  console.log(`✓ ${name} (${size}px)`);
}

// Ikon maskable (Android adaptive): konten di dalam safe area ±78%, latar penuh.
const inner = await sharp(src, opts)
  .resize(400, 400, {
    fit: "contain",
    background: { r: 0, g: 0, b: 0, alpha: 0 },
  })
  .png()
  .toBuffer();

await sharp({
  create: {
    width: 512,
    height: 512,
    channels: 4,
    background: "#ffffff",
  },
})
  .composite([{ input: inner, gravity: "center" }])
  .png()
  .toFile(path.join(out, "icon-maskable-512.png"));

console.log("✓ icon-maskable-512.png (512px)");
