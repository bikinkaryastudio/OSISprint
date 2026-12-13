/**
 * Cetak dokumen langsung dari browser (tanpa tab baru, tanpa unduhan).
 *
 * Kenapa bukan iframe tersembunyi?
 * Chrome/Edge mencetak dokumen tingkat atas, jadi iframe 1×1 yang off-screen
 * menghasilkan halaman kosong; viewer PDF bawaan juga menolak
 * iframe.contentWindow.print(). Karena itu dokumen disiapkan di lapisan
 * khusus halaman ini (`#printhub-print-root`) yang hanya tampil saat
 * `@media print`, lalu window.print() dipanggil.
 *
 * - Gambar (JPG/PNG) → <img> di lapisan cetak.
 * - PDF → dirender per halaman ke <canvas> memakai pdf.js.
 */
const ROOT_ID = "printhub-print-root";
const MAX_PAGES = 80;

/** Naik setiap kali lapisan cetak diisi ulang, agar pembersihan cetak lama
 *  tidak menghapus dokumen yang baru disiapkan. */
let generation = 0;

const isPdf = (type, name) =>
  /pdf/i.test(type || "") || /\.pdf$/i.test(name || "");

function printRoot() {
  let el = document.getElementById(ROOT_ID);
  if (!el) {
    el = document.createElement("div");
    el.id = ROOT_ID;
    el.setAttribute("aria-hidden", "true");
    document.body.appendChild(el);
  }
  el.innerHTML = "";
  generation += 1;
  el.dataset.printGen = String(generation);
  return el;
}

function addPage(el, node) {
  const page = document.createElement("div");
  page.className = "print-page";
  page.appendChild(node);
  el.appendChild(page);
}

/** pdf.js dimuat saat pertama kali mencetak PDF agar bundle awal tetap ringan. */
let pdfjsReady = null;
function loadPdfjs() {
  if (!pdfjsReady) {
    pdfjsReady = Promise.all([
      import("pdfjs-dist"),
      import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
    ]).then(([lib, worker]) => {
      lib.GlobalWorkerOptions.workerSrc = worker.default;
      return lib;
    });
  }
  return pdfjsReady;
}

async function renderPdf(el, url) {
  const { getDocument } = await loadPdfjs();
  const res = await fetch(url, { credentials: "same-origin" });
  if (!res.ok) throw new Error("Gagal memuat dokumen PDF.");
  const data = new Uint8Array(await res.arrayBuffer());
  const pdf = await getDocument({ data }).promise;

  const total = Math.min(pdf.numPages, MAX_PAGES);
  for (let i = 1; i <= total; i += 1) {
    const page = await pdf.getPage(i);
    const viewport = page.getViewport({ scale: 2 });
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    canvas.className = "print-canvas";
    addPage(el, canvas);
    await page.render({
      canvasContext: canvas.getContext("2d"),
      viewport,
    }).promise;
  }
  return pdf;
}

function renderImage(el, url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = "sync";
    img.onload = () => {
      addPage(el, img);
      resolve();
    };
    img.onerror = () => reject(new Error("Gagal memuat gambar."));
    img.src = url;
  });
}

function cleanup(el, gen) {
  if (el.dataset.printGen !== String(gen)) return;
  document.body.removeAttribute("data-printing");
  setTimeout(() => {
    if (el.dataset.printGen === String(gen)) el.remove();
  }, 3000);
}

/**
 * Siapkan lapisan cetak lalu buka dialog cetak browser.
 *
 * Catatan kebijakan: browser tidak pernah memberi tahu apakah kertas benar-benar
 * tercetak (petugas bisa menekan Cancel), jadi fungsi ini TIDAK menandai
 * antrean selesai. Antrean tetap "Menunggu" dan petugas menekan "Selesai Print"
 * sendiri; hanya jalur Electron yang bisa auto-selesai karena ia menerima
 * hasil nyata dari driver printer.
 *
 * @param {object} opts
 * @param {string} opts.url
 * @param {string} [opts.type]
 * @param {string} [opts.name]
 * @param {() => void} [opts.onAfterPrint] dipanggil setelah dialog cetak ditutup
 * @returns {Promise<boolean>} true bila dokumen siap dan print() dipanggil.
 */
export async function printDocument({ url, type, name, onAfterPrint }) {
  if (!url) return false;

  const el = printRoot();
  const gen = Number(el.dataset.printGen);
  let pdf = null;
  try {
    if (isPdf(type, name)) pdf = await renderPdf(el, url);
    else await renderImage(el, url);
  } catch {
    el.innerHTML = "";
    return false;
  }

  document.body.setAttribute("data-printing", "1");

  // Tunggu dua frame agar lapisan cetak sempat di-layout sebelum dialog dibuka.
  await new Promise((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(resolve))
  );

  let cleaned = false;
  let afterPrintHandler = null;
  const done = () => {
    if (cleaned) return;
    cleaned = true;
    if (afterPrintHandler)
      window.removeEventListener("afterprint", afterPrintHandler);
    try {
      pdf?.destroy?.();
    } catch {
      /* abaikan */
    }
    cleanup(el, gen);
  };

  afterPrintHandler = () => {
    done();
    onAfterPrint?.();
  };

  window.addEventListener("afterprint", afterPrintHandler);
  try {
    window.focus();
    window.print();
  } catch {
    done();
    return false;
  }  // Jaring pengaman bila afterprint tidak pernah dipanggil (mis. cetak diam).
  setTimeout(done, 90000);
  return true;
}
