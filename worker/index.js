/**
 * OSIS PrintHub — API Worker
 *
 * Persisten di Cloudflare:
 *   env.DB    → D1 (SQLite) : antrean, petugas, ekstra & kuota, pengaturan, status printer
 *   env.FILES → R2 (bucket) : dokumen unggahan
 *   env.ASSETS→ file statis hasil build Vite (SPA) termasuk rute /admin
 *
 * Semua tabel dibuat otomatis dan diisi data awal (seed) saat request pertama.
 */

const MAX_UPLOAD = 15 * 1024 * 1024; // 15 MB
const MAX_UPLOAD_LABEL = "15 MB";

/* Penjaga penyalahgunaan Cetak Mandiri (Buku Tamu) — tanpa PIN.
   Membatasi jumlah kiriman, total ukuran file, dan lembar per kiriman. */
const GUEST_MAX_LEMBAR = 50; // lembar per satu kiriman
// Default batas Cetak Mandiri per jam. Nilai aktif dibaca dari Pengaturan Sistem.
const GUEST_DEFAULT_IP_PRINTS = 150; // kiriman per IP per jam
const GUEST_DEFAULT_IP_BYTES_MB = 500; // MB per IP per jam
const GUEST_DEFAULT_GLOBAL_PRINTS = 300; // semua IP, per jam
const GUEST_WINDOW_MS = 60 * 60 * 1000;

const DEFAULT_ADMIN_PIN = "2000";
const DEFAULT_SUPER_PIN = "0812"; // Master PIN Super Admin (Developer)
const LEGACY_ADMIN_PIN = "1234";
const DEFAULT_QR_KEY = "meja-osis";
const DEFAULT_EKSTRA = [
  "OSIS",
  "MPK",
  "Pramuka",
  "Paskibra",
  "PMR",
  "Rohis",
  "Jurnalistik/DKV",
  "Olahraga",
];

/* Daftar resmi Pengurus OSIS SMK Negeri 1 Kendal, Masa Bakti 2026/2027.
   Format: [nama, kelas, jabatan]. NIS sengaja kosong — diisi petugas saat
   check-in karena dokumen struktur tidak memuat NIS. */
const PENGURUS_2026 = [
  ["AIS FRADEA KAMILA", "XI MP 2", "Ketua OSIS"],
  ["ANDREAN JUNIANTO", "XI AK 1", "Wakil Ketua 1"],
  ["ZIVARA SARAWETA", "X MPLB 2", "Wakil Ketua 2"],
  ["SAFA QONITATUZ ZAHRA", "XI MP 2", "Sekretaris Umum"],
  ["AHMAD THORIQ SYIHAB", "XI DKV 2", "Sekretaris 1"],
  ["ANI WAHYUNI", "X MPLB 2", "Sekretaris 2"],
  ["NAJLA HAYFA ZALIKHAA", "XI AK 3", "Bendahara Umum"],
  ["ZHASKIA DWI MAYYUZA", "XI BR 2", "Bendahara 1"],
  ["SHAFIQA FIDHA NARESWARA", "X AKL 1", "Bendahara 2"],
  ["BILQIS KURNIAWATI RAMADHANI", "X BUS 1", "Koordinator Sekbid 1"],
  ["AURA AYATUL HUSNA", "X DKV 1", "Anggota Sekbid 1"],
  ["AMANDA ATHOFUN NISA", "X MPLB 1", "Anggota Sekbid 1"],
  ["INAROTUL HABIBAH", "X AKL 1", "Koordinator Sekbid 2"],
  ["AFNI HANITA", "X MPLB 1", "Anggota Sekbid 2"],
  ["UNGZILA RIZQIANA", "XI MP 2", "Koordinator Sekbid 3"],
  ["PUTRI ADELIA", "X BP", "Anggota Sekbid 3"],
  ["YUMNA IZZATI NAFI'AH", "X MPLB 2", "Anggota Sekbid 3"],
  ["REGINA NIRMA MAHARANI", "XI MP 1", "Koordinator Sekbid 4"],
  ["NUR IZZA AMALINA", "X MPLB 2", "Anggota Sekbid 4"],
  ["NUR AINI HIDAYATI", "X AKL 2", "Anggota Sekbid 4"],
  ["LUTFIKA CAHAYA AGUSTINA", "XI MP 2", "Koordinator Sekbid 5"],
  ["AJENG PRADIPTA SIWI", "X PM 2", "Anggota Sekbid 5"],
  ["KHILYATUL MAULA", "X MPLB 2", "Anggota Sekbid 5"],
  ["NAKHLAH KUNI ZAKIAH", "XI BR 2", "Koordinator Sekbid 6"],
  ["SUMARTO YUGA PRATAMA", "X AKL 2", "Anggota Sekbid 6"],
  ["WADANI CAHYA", "X MPLB 1", "Anggota Sekbid 6"],
  ["NAJWA ASHIFA", "X MPLB 2", "Koordinator Sekbid 7"],
  ["KENZIE PRIYAMBADA SUBIYANTO", "X DKV 2", "Anggota Sekbid 7"],
  ["MELATI KIRANA MAHARANI", "X MPLB 2", "Anggota Sekbid 7"],
  ["GAFNI PUTRI DEWANTARI", "X AKL 1", "Koordinator Sekbid 8"],
  ["NASHA DEVIKA FIMELDIAN NAHILAH", "X DKV 2", "Anggota Sekbid 8"],
  ["JENIFER RUBY KOH I NOR SIREGAR", "X BP", "Koordinator Sekbid 9"],
  ["RAFIF KAMAL ARDI SAPUTRA", "X DKV 2", "Anggota Sekbid 9"],
  ["RAFAEL DIAZ PUTRA BAYUTAMA", "X DKV 2", "Anggota Sekbid 9"],
  [
    "KEISYA LAKSMI MAHESRAWI ASTUTININGTYAS TRI DINOTO",
    "X PM 2",
    "Koordinator Sekbid 10",
  ],
  ["MALCA AULYA IZZATUNNISA", "X DKV 1", "Anggota Sekbid 10"],
];

const PENGURUS_SEED_KEY = "pengurus_2026_seeded";

/* ---------------------------------------------------------------- helpers */
const pad = (n) => String(n).padStart(2, "0");
const nowISO = () => new Date().toISOString();
const monthKey = (d = new Date()) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });

const bad = (message, status = 400) => json({ error: message }, status);

const tooMany = (message, retryAfter = 900) =>
  new Response(JSON.stringify({ error: message }), {
    status: 429,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "retry-after": String(retryAfter),
    },
  });

const clientIp = (request) =>
  (
    request.headers.get("cf-connecting-ip") ||
    (request.headers.get("x-forwarded-for") || "").split(",")[0].trim() ||
    "tanpa-ip"
  ).slice(0, 64);

// IP disimpan sebagai hash, bukan teks asli.
async function ipHash(ip) {
  const buf = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`printhub:${ip}`)
  );
  return [...new Uint8Array(buf)]
    .slice(0, 8)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

// Naikkan penghitung jendela 1 jam untuk satu kunci, lalu kembalikan isinya.
// Satu pernyataan UPSERT supaya aman saat ada beberapa permintaan bersamaan.
async function bumpLimit(env, key, bytes = 0) {
  const at = nowISO();
  const cutoff = new Date(Date.now() - GUEST_WINDOW_MS).toISOString();
  await env.DB.prepare(
    `INSERT INTO access_limits (key, window_start, count, bytes) VALUES (?, ?, 1, ?)
     ON CONFLICT(key) DO UPDATE SET
       count = CASE WHEN access_limits.window_start <= ? THEN 1 ELSE access_limits.count + 1 END,
       bytes = CASE WHEN access_limits.window_start <= ? THEN excluded.bytes ELSE access_limits.bytes + excluded.bytes END,
       window_start = CASE WHEN access_limits.window_start <= ? THEN excluded.window_start ELSE access_limits.window_start END`
  )
    .bind(key, at, bytes, cutoff, cutoff, cutoff)
    .run();
  return (
    (await env.DB.prepare(
      "SELECT count, bytes FROM access_limits WHERE key = ?"
    )
      .bind(key)
      .first()) || { count: 1, bytes }
  );
}

const clampInt = (value, fallback, min, max) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
};

/** Batas Cetak Mandiri aktif dari Pengaturan Sistem, dengan nilai aman. */
async function guestLimits(env) {
  const s = await getSettings(env);
  const ipPrints = clampInt(
    s.guest_ip_prints,
    GUEST_DEFAULT_IP_PRINTS,
    1,
    10000
  );
  const ipBytesMb = clampInt(
    s.guest_ip_bytes_mb,
    GUEST_DEFAULT_IP_BYTES_MB,
    1,
    20000
  );
  const globalPrints = clampInt(
    s.guest_global_prints,
    GUEST_DEFAULT_GLOBAL_PRINTS,
    1,
    20000
  );
  return {
    ipPrints,
    ipBytesMb,
    ipBytes: ipBytesMb * 1024 * 1024,
    globalPrints,
  };
}

const hex = (bytes = 3) => {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return [...buf].map((b) => b.toString(16).padStart(2, "0")).join("");
};

/* ----------------------------------------------------------------- schema */
const SCHEMA = `
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS petugas (
  id TEXT PRIMARY KEY,
  nama TEXT NOT NULL,
  nis TEXT NOT NULL DEFAULT '',
  kelas TEXT NOT NULL DEFAULT '',
  jabatan TEXT NOT NULL DEFAULT '-',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS admin_access_logs (
  id TEXT PRIMARY KEY,
  tipe_akses TEXT NOT NULL DEFAULT 'UTAMA',
  nama_petugas TEXT NOT NULL,
  nis TEXT NOT NULL DEFAULT '',
  kelas TEXT NOT NULL DEFAULT '',
  alasan TEXT,
  token TEXT,
  waktu_masuk TEXT NOT NULL,
  waktu_keluar TEXT,
  total_dokumen_dicetak INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_access_logs_masuk ON admin_access_logs (waktu_masuk DESC);
CREATE TABLE IF NOT EXISTS ekstra (
  id TEXT PRIMARY KEY,
  nama TEXT NOT NULL UNIQUE,
  batas INTEGER NOT NULL DEFAULT 100,
  terpakai INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS requests (
  id TEXT PRIMARY KEY,
  kode TEXT NOT NULL,
  nama TEXT NOT NULL,
  ekstra TEXT NOT NULL,
  lembar INTEGER NOT NULL,
  kertas TEXT NOT NULL,
  warna TEXT NOT NULL,
  catatan TEXT,
  status TEXT NOT NULL DEFAULT 'menunggu',
  created_at TEXT NOT NULL,
  started_at TEXT,
  finished_at TEXT,
  petugas TEXT,
  mode TEXT NOT NULL DEFAULT 'piket',
  nis TEXT NOT NULL DEFAULT '',
  kelas TEXT NOT NULL DEFAULT '',
  keperluan TEXT,
  alasan_tolak TEXT,
  file_name TEXT,
  file_key TEXT,
  file_size INTEGER,
  file_type TEXT
);
CREATE TABLE IF NOT EXISTS printer (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  nama_printer TEXT,
  status_koneksi TEXT NOT NULL DEFAULT 'offline',
  kondisi_fisik TEXT NOT NULL DEFAULT 'ready',
  status_detail TEXT,
  last_heartbeat TEXT,
  pc_last_seen TEXT,
  status_manual INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS access_limits (
  key TEXT PRIMARY KEY,
  window_start TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  bytes INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_petugas_nama ON petugas (nama);
CREATE INDEX IF NOT EXISTS idx_requests_created ON requests (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_requests_file ON requests (file_key);
`;

// Jangan menyimpan promise init di level modul: promise dari request lama
// tidak boleh ditunggu oleh request berikutnya (Workers menolaknya dan
// menghasilkan error 500). Cukup simpan penanda selesai.
let dbReady = false;

async function ensureDb(env) {
  if (dbReady) return;
  await init(env);
  dbReady = true;
}

async function init(env) {
  // D1 "exec" memecah per baris, jadi DDL dijalankan satu per satu.
  for (const stmt of SCHEMA.split(";")
    .map((s) => s.trim())
    .filter(Boolean)) {
    await env.DB.prepare(stmt).run();
  }

  // Migrasi kolom baru untuk instalasi lama (gagal bila kolom sudah ada).
  const migrations = [
    "ALTER TABLE printer ADD COLUMN status_manual INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE petugas ADD COLUMN nis TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE petugas ADD COLUMN kelas TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE admin_access_logs ADD COLUMN token TEXT",
    "ALTER TABLE requests ADD COLUMN mode TEXT NOT NULL DEFAULT 'piket'",
    "ALTER TABLE requests ADD COLUMN nis TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE requests ADD COLUMN kelas TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE requests ADD COLUMN keperluan TEXT",
  ];
  for (const stmt of migrations) {
    try {
      await env.DB.prepare(stmt).run();
    } catch {
      // kolom sudah ada
    }
  }

  // Migrasi satu kali daftar pengurus 2026/2027.
  //
  // Aturan:
  // - Seed HANYA diisi saat tabel petugas benar-benar kosong (instalasi baru).
  // - Penanda seed disimpan dalam transaksi yang sama dengan baris seed, jadi
  //   tidak mungkin ada seed tanpa penanda.
  // - Bila penanda sudah ada, migrasi tidak menyentuh tabel sama sekali.
  //   Hasil hapus/ubah dari Pengaturan Sistem tetap menjadi sumber kebenaran
  //   dan tidak akan ditimpa atau muncul lagi.
  const seeded = await env.DB.prepare(
    "SELECT value FROM settings WHERE key = ?"
  )
    .bind(PENGURUS_SEED_KEY)
    .first();

  if (!seeded) {
    // Bersihkan nama dummy versi lama sekali saja, sebelum menghitung isi.
    await env.DB.prepare("DELETE FROM petugas WHERE id LIKE 'seed-%'").run();

    const countRow = await env.DB.prepare(
      "SELECT COUNT(*) AS total FROM petugas"
    ).first();
    const totalPetugas = Number(countRow?.total || 0);
    const createdAt = nowISO();
    const stmts = [];

    // Database lama yang sudah punya pengurus tidak diisi ulang: hanya diberi
    // penanda supaya migrasi ini tidak pernah berjalan lagi.
    if (totalPetugas === 0) {
      PENGURUS_2026.forEach(([nama, kelas, jabatan], i) => {
        stmts.push(
          env.DB.prepare(
            "INSERT OR IGNORE INTO petugas (id, nama, nis, kelas, jabatan, created_at) VALUES (?, ?, '', ?, ?, ?)"
          ).bind(`osis-2026-${pad(i + 1)}`, nama, kelas, jabatan, createdAt)
        );
      });
    }

    stmts.push(
      env.DB.prepare(
        "INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)"
      ).bind(PENGURUS_SEED_KEY, createdAt)
    );

    // D1 batch berjalan dalam satu transaksi.
    await env.DB.batch(stmts);
  }

  const now = nowISO();
  const stmts = [
    env.DB.prepare(
      "INSERT OR IGNORE INTO settings (key, value) VALUES ('admin_pin', ?)"
    ).bind(DEFAULT_ADMIN_PIN),
    env.DB.prepare(
      "INSERT OR IGNORE INTO settings (key, value) VALUES ('super_admin_pin', ?)"
    ).bind(DEFAULT_SUPER_PIN),
    env.DB.prepare(
      "INSERT OR IGNORE INTO settings (key, value) VALUES ('guest_ip_prints', ?)"
    ).bind(String(GUEST_DEFAULT_IP_PRINTS)),
    env.DB.prepare(
      "INSERT OR IGNORE INTO settings (key, value) VALUES ('guest_ip_bytes_mb', ?)"
    ).bind(String(GUEST_DEFAULT_IP_BYTES_MB)),
    env.DB.prepare(
      "INSERT OR IGNORE INTO settings (key, value) VALUES ('guest_global_prints', ?)"
    ).bind(String(GUEST_DEFAULT_GLOBAL_PRINTS)),
    env.DB.prepare(
      "INSERT OR IGNORE INTO settings (key, value) VALUES ('qr_access_key', ?)"
    ).bind(DEFAULT_QR_KEY),
    // Konsep Akses Cadangan sudah dihapus: buang kunci lama bila masih ada.
    env.DB.prepare("DELETE FROM settings WHERE key = 'pin_cadangan'"),
    env.DB.prepare(
      "INSERT OR IGNORE INTO settings (key, value) VALUES ('counter', '0')"
    ),
    env.DB.prepare(
      "INSERT OR IGNORE INTO settings (key, value) VALUES ('periode', ?)"
    ).bind(monthKey()),
    env.DB.prepare(
      "INSERT OR IGNORE INTO printer (id, nama_printer, status_koneksi, kondisi_fisik, status_detail) VALUES (1, 'Printer Utama Ruang OSIS', 'offline', 'ready', 'Menunggu laporan dari PC utama')"
    ),
  ];

  for (const nama of DEFAULT_EKSTRA) {
    stmts.push(
      env.DB.prepare(
        "INSERT OR IGNORE INTO ekstra (id, nama, batas, terpakai, created_at) VALUES (?, ?, 100, 0, ?)"
      ).bind(`seed-${nama.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`, nama, now)
    );
  }

  await env.DB.batch(stmts);

  // Migrasi sekali jalan: instalasi yang masih memakai PIN default lama
  // (1234) dipindahkan ke default baru (2000). PIN yang sudah diganti tidak disentuh.
  if (DEFAULT_ADMIN_PIN !== LEGACY_ADMIN_PIN) {
    await env.DB.prepare(
      "UPDATE settings SET value = ? WHERE key = 'admin_pin' AND value = ?"
    )
      .bind(DEFAULT_ADMIN_PIN, LEGACY_ADMIN_PIN)
      .run();
  }

  await ensurePeriod(env);
}

/** Reset pemakaian kuota otomatis saat bulan berganti. */
async function ensurePeriod(env) {
  const month = monthKey();
  const row = await env.DB.prepare(
    "SELECT value FROM settings WHERE key = 'periode'"
  ).first();
  if (row && row.value === month) return;
  await env.DB.batch([
    env.DB.prepare(
      "INSERT INTO settings (key, value) VALUES ('periode', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
    ).bind(month),
    env.DB.prepare("UPDATE ekstra SET terpakai = 0"),
  ]);
}

async function getSettings(env) {
  const { results } = await env.DB.prepare(
    "SELECT key, value FROM settings"
  ).all();
  return Object.fromEntries((results || []).map((r) => [r.key, r.value]));
}

async function setSetting(env, key, value) {
  await env.DB.prepare(
    "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
  )
    .bind(key, String(value))
    .run();
}

/* ------------------------------------------------------------- mapping */
const mapRequest = (r) => ({
  id: r.id,
  kode: r.kode,
  nama: r.nama,
  ekstra: r.ekstra,
  lembar: r.lembar,
  kertas: r.kertas,
  warna: r.warna,
  catatan: r.catatan || "",
  status: r.status,
  createdAt: r.created_at,
  startedAt: r.started_at,
  finishedAt: r.finished_at,
  petugas: r.petugas,
  // "piket" = pengajuan HP yang dicetak petugas, "mandiri" = buku tamu PC.
  mode: r.mode || "piket",
  nis: r.nis || "",
  kelas: r.kelas || "",
  keperluan: r.keperluan || "",
  alasanTolak: r.alasan_tolak,
  file: r.file_key
    ? {
        name: r.file_name,
        storedName: r.file_key,
        size: r.file_size,
        type: r.file_type,
      }
    : null,
});

const mapAccessLog = (a) => ({
  id: a.id,
  tipeAkses: a.tipe_akses,
  namaPetugas: a.nama_petugas,
  nis: a.nis || "",
  kelas: a.kelas || "",
  alasan: a.alasan || "",
  waktuMasuk: a.waktu_masuk,
  waktuKeluar: a.waktu_keluar || null,
  totalDokumenDicetak: Number(a.total_dokumen_dicetak) || 0,
});

const mapPrinter = (p) =>
  p
    ? {
        nama_printer: p.nama_printer,
        status_koneksi: p.status_koneksi,
        kondisi_fisik: p.kondisi_fisik,
        status_detail: p.status_detail || "",
        last_heartbeat: p.last_heartbeat,
        pc_last_seen: p.pc_last_seen,
        status_manual: Number(p.status_manual) === 1 ? 1 : 0,
      }
    : null;

/** Heartbeat PC dianggap basi setelah 45 detik tanpa sinyal. */
const PC_STALE_MS = 45000;

/**
 * Status printer otomatis mengikuti kehadiran PC utama.
 * - Petugas memilih status manual (Offline / Kendala) → jangan diubah otomatis.
 * - Tidak ada sinyal heartbeat PC maupun watcher lebih dari 45 detik → offline.
 */
async function syncPrinterPresence(env, row) {
  if (!row || Number(row.status_manual) === 1) return row;

  const lastSeen = Math.max(
    row.pc_last_seen ? Date.parse(row.pc_last_seen) || 0 : 0,
    row.last_heartbeat ? Date.parse(row.last_heartbeat) || 0 : 0
  );
  const stale = Date.now() - lastSeen > PC_STALE_MS;

  if (!stale) return row;
  if (row.status_koneksi === "offline") return row;

  const detail = "Dashboard admin tidak aktif — menunggu PC utama.";
  await env.DB.prepare(
    "UPDATE printer SET status_koneksi = 'offline', kondisi_fisik = 'ready', status_detail = ? WHERE id = 1 AND status_manual = 0"
  )
    .bind(detail)
    .run();

  return {
    ...row,
    status_koneksi: "offline",
    kondisi_fisik: "ready",
    status_detail: detail,
  };
}

/**
 * Otorisasi panel admin: PIN Admin utama, atau token sesi piket yang masih
 * aktif (dipakai dashboard setelah petugas check-in).
 */
async function adminAuth(request, env, settings, { allowEnded = false } = {}) {
  const pin = String(request.headers.get("x-admin-pin") || "");
  if (pin && pin === String(settings.admin_pin))
    return { ok: true, via: "pin" };

  const token = String(request.headers.get("x-access-token") || "");
  if (token) {
    const row = await env.DB.prepare(
      allowEnded
        ? "SELECT id FROM admin_access_logs WHERE token = ?"
        : "SELECT id FROM admin_access_logs WHERE token = ? AND waktu_keluar IS NULL"
    )
      .bind(token)
      .first();
    if (row) return { ok: true, via: "token", logId: row.id };
  }
  return { ok: false };
}

async function snapshot(env) {
  await ensureDb(env);
  await ensurePeriod(env);

  const [s, ek, pt, rq, pr] = await env.DB.batch([
    env.DB.prepare("SELECT key, value FROM settings"),
    env.DB.prepare("SELECT id, nama, batas, terpakai FROM ekstra ORDER BY created_at"),
    env.DB.prepare("SELECT id, nama, nis, kelas, jabatan FROM petugas ORDER BY nama"),
    env.DB.prepare("SELECT * FROM requests ORDER BY created_at DESC LIMIT 500"),
    env.DB.prepare("SELECT * FROM printer WHERE id = 1"),
  ]);

  const settings = Object.fromEntries(
    (s.results || []).map((r) => [r.key, r.value])
  );

  const printerRow = await syncPrinterPresence(env, (pr.results || [])[0]);

  return {
    periode: settings.periode,
    settings: { kunciMeja: settings.qr_access_key },
    ekstra: (ek.results || []).map((r) => ({
      id: r.id,
      nama: r.nama,
      batasKuota: r.batas,
      terpakai: r.terpakai,
    })),
    petugas: pt.results || [],
    requests: (rq.results || []).map(mapRequest),
    printer: mapPrinter(printerRow),
    serverTime: nowISO(),
  };
}

/* ----------------------------------------------------------------- routes */
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";
    const method = request.method;

    try {
      if (path.startsWith("/api/")) {
        return await handleApi(request, env, path, method, url);
      }

      // Aset statis + SPA fallback (termasuk /admin) diatur oleh binding ASSETS.
      return await env.ASSETS.fetch(request);
    } catch (err) {
      return bad(err?.message || "Terjadi kesalahan pada server.", 500);
    }
  },
};

async function handleApi(request, env, path, method, url) {
  /* ------------------------------------------------------------- publik */
  if (path === "/api/state" && method === "GET") {
    return json(await snapshot(env));
  }

  if (path === "/api/verify" && method === "POST") {
    const body = await request.json().catch(() => ({}));
    const settings = await getSettings(env);

    if (body?.type === "meja") {
      if (String(body?.key || "").trim() === String(settings.qr_access_key))
        return json({ ok: true });
      return bad("Kode akses meja salah atau sudah diganti pengurus.", 401);
    }
    if (String(body?.pin || "") === String(settings.admin_pin))
      return json({ ok: true });
    return bad("PIN Admin salah. Coba lagi.", 401);
  }

  /* ------------------------------------------------ check-in petugas jaga */
  if (path === "/api/admin/access" && method === "POST") {
    await ensureDb(env);
    const body = await request.json().catch(() => ({}));
    const settings = await getSettings(env);
    const tipe = body?.tipe === "SUPER_ADMIN" ? "SUPER_ADMIN" : "UTAMA";

    const pin = String(body?.pin || "");
    let nama;
    let nis;
    let kelas;
    let alasan;

    if (tipe === "SUPER_ADMIN") {
      const master = String(settings.super_admin_pin || DEFAULT_SUPER_PIN);
      if (pin !== master)
        return bad("Master PIN Super Admin salah. Coba lagi.", 401);
      nama = "Super Admin • Bikin Karya Studio × IMAJEFLIX (Arkan)";
      nis = "";
      kelas = "Developer";
      alasan = "";
    } else {
      if (pin !== String(settings.admin_pin))
        return bad("PIN Pengurus OSIS salah. Coba lagi.", 401);

      nama = String(body?.nama || "").trim();
      nis = String(body?.nis || "").trim();
      kelas = String(body?.kelas || "").trim();
      alasan = String(body?.alasan || "").trim();

      if (!nama) return bad("Nama lengkap petugas wajib diisi.");
      if (!/^\d{3,20}$/.test(nis))
        return bad("NIS wajib berupa angka (3–20 digit).");
      if (!kelas) return bad("Kelas wajib diisi — mis. XI DKV 2.");
    }

    const log = {
      id: crypto.randomUUID(),
      tipeAkses: tipe,
      namaPetugas: nama,
      nis,
      kelas,
      alasan: "",
      token: `${crypto.randomUUID()}${hex(4)}`,
      waktuMasuk: nowISO(),
    };

    await env.DB.prepare(
      `INSERT INTO admin_access_logs (id, tipe_akses, nama_petugas, nis, kelas, alasan, token, waktu_masuk, waktu_keluar, total_dokumen_dicetak)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, 0)`
    )
      .bind(
        log.id,
        log.tipeAkses,
        log.namaPetugas,
        log.nis,
        log.kelas,
        log.alasan,
        log.token,
        log.waktuMasuk
      )
      .run();

    return json({
      log: {
        id: log.id,
        tipeAkses: log.tipeAkses,
        namaPetugas: log.namaPetugas,
        nis: log.nis,
        kelas: log.kelas,
        alasan: log.alasan,
        waktuMasuk: log.waktuMasuk,
        waktuKeluar: null,
        totalDokumenDicetak: 0,
      },
      token: log.token,
    });
  }

  /* ------------------------- pemakaian Cetak Mandiri (peringatan dini) */
  if (path === "/api/admin/guest-usage" && method === "GET") {
    await ensureDb(env);
    const settings = await getSettings(env);
    const auth = await adminAuth(request, env, settings);
    if (!auth.ok) return bad("PIN Admin salah.", 401);

    const limits = await guestLimits(env);
    const cutoff = new Date(Date.now() - GUEST_WINDOW_MS).toISOString();
    const ipRow = await env.DB.prepare(
      "SELECT MAX(count) AS prints, MAX(bytes) AS bytes FROM access_limits WHERE key LIKE 'guest:ip:%' AND window_start > ?"
    )
      .bind(cutoff)
      .first();
    const globalRow = await env.DB.prepare(
      "SELECT count FROM access_limits WHERE key = 'guest:global' AND window_start > ?"
    )
      .bind(cutoff)
      .first();

    return json({
      windowMinutes: GUEST_WINDOW_MS / 60000,
      warnPercent: 80,
      ip: {
        prints: Number(ipRow?.prints) || 0,
        printCap: limits.ipPrints,
        bytes: Number(ipRow?.bytes) || 0,
        bytesCap: limits.ipBytes,
      },
      global: {
        prints: Number(globalRow?.count) || 0,
        printCap: limits.globalPrints,
      },
    });
  }

  if (path === "/api/admin/access-logs" && method === "GET") {
    await ensureDb(env);
    const settings = await getSettings(env);
    const auth = await adminAuth(request, env, settings);
    if (!auth.ok) return bad("PIN Admin salah.", 401);

    const { results } = await env.DB.prepare(
      "SELECT * FROM admin_access_logs ORDER BY waktu_masuk DESC LIMIT 500"
    ).all();
    return json({ logs: (results || []).map(mapAccessLog) });
  }

  const endAccess = path.match(/^\/api\/admin\/access\/([^/]+)\/end$/);
  if (endAccess && method === "POST") {
    await ensureDb(env);
    const settings = await getSettings(env);
    // Token yang lognya sudah ditutup tetap boleh menutup lagi: penutupan
    // bersifat idempoten (COALESCE), jadi percobaan ulang tidak membuat sesi
    // pengguna tersangkut tanpa bisa logout.
    const auth = await adminAuth(request, env, settings, { allowEnded: true });
    if (!auth.ok) return bad("Sesi tidak valid. Masuk ulang.", 401);

    const id = endAccess[1];
    const row = await env.DB.prepare(
      "SELECT * FROM admin_access_logs WHERE id = ?"
    )
      .bind(id)
      .first();
    if (!row) return bad("Log akses tidak ditemukan.", 404);

    const at = nowISO();
    await env.DB.prepare(
      "UPDATE admin_access_logs SET waktu_keluar = COALESCE(waktu_keluar, ?) WHERE id = ?"
    )
      .bind(at, id)
      .run();

    const after = await env.DB.prepare(
      "SELECT * FROM admin_access_logs WHERE id = ?"
    )
      .bind(id)
      .first();
    return json({ ok: true, log: mapAccessLog(after) });
  }

  /* ---------------------------------------------------------- pengajuan */
  if (path === "/api/requests" && method === "POST") {
    await ensureDb(env);
    const settings = await getSettings(env);

    let form;
    try {
      form = await request.formData();
    } catch {
      return bad("Format unggahan tidak valid.");
    }

    const key = String(form.get("key") || "").trim();
    if (key !== String(settings.qr_access_key))
      return bad(
        "Kode akses meja tidak valid atau sudah diganti. Scan ulang QR di meja Ruang OSIS.",
        403
      );

    const nama = String(form.get("nama") || "").trim();
    const ekstraNama = String(form.get("ekstra") || "").trim();
    const lembar = Number(form.get("lembar"));
    const kertas = String(form.get("kertas") || "A4");
    const warna = String(form.get("warna") || "Hitam Putih");
    const catatan = String(form.get("catatan") || "").trim();
    const file = form.get("file");

    if (!nama) return bad("Nama penanggung jawab wajib diisi.");

    const ekstra = await env.DB.prepare(
      "SELECT * FROM ekstra WHERE nama = ?"
    )
      .bind(ekstraNama)
      .first();
    if (!ekstra) return bad("Asal ekstra tidak valid.");
    if (!Number.isFinite(lembar) || lembar < 1 || lembar > 999)
      return bad("Estimasi jumlah lembar harus antara 1 dan 999.");
    if (!["A4", "F4"].includes(kertas)) return bad("Ukuran kertas tidak valid.");
    if (!["Hitam Putih", "Full Warna"].includes(warna))
      return bad("Mode warna tidak valid.");

    if (!file || typeof file === "string" || !file.size)
      return bad("Dokumen wajib diunggah.");
    if (file.size > MAX_UPLOAD)
      return bad(
        `Ukuran file terlalu besar (${(file.size / 1024 / 1024).toFixed(
          1
        )} MB). Maksimal ${MAX_UPLOAD_LABEL}.`,
        413
      );

    // Hanya PDF & gambar: dua format ini bisa langsung dicetak lewat
    // "Print Sekarang" tanpa perlu dibuka di aplikasi lain.
    const allowed =
      /^(application\/pdf|image\/(jpeg|png))$/.test(file.type || "") ||
      /\.(pdf|jpe?g|png)$/i.test(file.name || "");
    if (!allowed)
      return bad("Format file harus PDF, JPG, atau PNG.");

    const sisa = Math.max(0, ekstra.batas - ekstra.terpakai);
    if (lembar > sisa)
      return bad(
        "Kuota bulanan ekstra habis/tidak mencukupi, hubungi pengurus OSIS.",
        409
      );

    const extMatch = /\.([a-z0-9]+)$/i.exec(file.name || "");
    const fileKey = `${crypto.randomUUID()}${
      extMatch ? "." + extMatch[1].toLowerCase() : ""
    }`;

    await env.FILES.put(fileKey, await file.arrayBuffer(), {
      httpMetadata: {
        contentType: file.type || "application/octet-stream",
      },
    });

    await env.DB.prepare(
      "UPDATE settings SET value = CAST(CAST(value AS INTEGER) + 1 AS TEXT) WHERE key = 'counter'"
    ).run();
    const counterRow = await env.DB.prepare(
      "SELECT value FROM settings WHERE key = 'counter'"
    ).first();
    const counter = Number(counterRow?.value || 1);

    const record = {
      id: crypto.randomUUID(),
      kode: `A${String(counter).padStart(3, "0")}`,
      nama,
      ekstra: ekstra.nama,
      lembar,
      kertas,
      warna,
      catatan,
      status: "menunggu",
      createdAt: nowISO(),
      file: {
        name: file.name,
        storedName: fileKey,
        size: file.size,
        type: file.type,
      },
    };

    await env.DB.prepare(
      `INSERT INTO requests (id, kode, nama, ekstra, lembar, kertas, warna, catatan, status, created_at, file_name, file_key, file_size, file_type)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'menunggu', ?, ?, ?, ?, ?)`
    )
      .bind(
        record.id,
        record.kode,
        record.nama,
        record.ekstra,
        record.lembar,
        record.kertas,
        record.warna,
        record.catatan,
        record.createdAt,
        record.file.name,
        record.file.storedName,
        record.file.size,
        record.file.type
      )
      .run();

    return json(record);
  }

  /* --------------------------- cetak mandiri (buku tamu) di PC utama */
  if (path === "/api/guest-print" && method === "POST") {
    await ensureDb(env);
    await ensurePeriod(env);

    let form;
    try {
      form = await request.formData();
    } catch {
      return bad("Format unggahan tidak valid.");
    }

    const nama = String(form.get("nama") || "").trim();
    const nis = String(form.get("nis") || "").replace(/\D/g, "");
    const kelas = String(form.get("kelas") || "").trim();
    const ekstraNama = String(form.get("ekstra") || "").trim();
    const keperluan = String(form.get("keperluan") || "").trim();
    const lembar = Number(form.get("lembar") || 1);
    const kertas = String(form.get("kertas") || "A4");
    const warna = String(form.get("warna") || "Hitam Putih");
    const file = form.get("file");

    if (!nama) return bad("Nama lengkap wajib diisi.");
    if (!/^\d{3,20}$/.test(nis))
      return bad("NIS wajib berupa angka (3–20 digit).");
    if (!kelas) return bad("Kelas wajib diisi — mis. XI DKV 2.");
    if (!ekstraNama)
      return bad("Asal ekstrakurikuler / panitia / umum wajib dipilih.");
    if (!keperluan) return bad("Keperluan cetak wajib diisi.");
    if (!Number.isFinite(lembar) || lembar < 1 || lembar > 999)
      return bad("Jumlah lembar harus antara 1 dan 999.");
    if (lembar > GUEST_MAX_LEMBAR)
      return bad(
        `Cetak mandiri maksimal ${GUEST_MAX_LEMBAR} lembar per kiriman. Untuk jumlah lebih banyak, minta petugas piket.`
      );
    if (!["A4", "F4"].includes(kertas)) return bad("Ukuran kertas tidak valid.");
    if (!["Hitam Putih", "Full Warna"].includes(warna))
      return bad("Mode warna tidak valid.");

    if (!file || typeof file === "string" || !file.size)
      return bad("Dokumen wajib diunggah.");
    if (file.size > MAX_UPLOAD)
      return bad(
        `Ukuran file terlalu besar (${(file.size / 1024 / 1024).toFixed(
          1
        )} MB). Maksimal ${MAX_UPLOAD_LABEL}.`,
        413
      );
    const allowed =
      /^(application\/pdf|image\/(jpeg|png))$/.test(file.type || "") ||
      /\.(pdf|jpe?g|png)$/i.test(file.name || "");
    if (!allowed)
      return bad("Format file harus PDF, JPG, atau PNG.");

    // Permintaan harus datang dari halaman PrintHub sendiri (bukan situs lain).
    const origin = request.headers.get("origin");
    if (origin) {
      let originHost = "";
      try {
        originHost = new URL(origin).host;
      } catch {
        originHost = "";
      }
      if (originHost !== new URL(request.url).host)
        return bad("Permintaan harus berasal dari aplikasi OSIS PrintHub.", 403);
    }

    // Batas per IP: jumlah kiriman dan total ukuran file per jam.
    const limits = await guestLimits(env);
    const ip = await ipHash(clientIp(request));
    const ipLimit = await bumpLimit(env, `guest:ip:${ip}`, file.size);
    if (ipLimit.count > limits.ipPrints)
      return tooMany(
        `Batas ${limits.ipPrints} cetak mandiri per jam dari jaringan ini sudah tercapai. Coba lagi nanti atau minta petugas piket.`
      );
    if (ipLimit.bytes > limits.ipBytes)
      return tooMany(
        `Batas total ${limits.ipBytesMb} MB file cetak mandiri per jam dari jaringan ini sudah tercapai. Coba lagi nanti atau minta petugas piket.`
      );

    // Batas seluruh mesin, supaya kuota ekstra dan R2 tidak terkuras.
    const globalLimit = await bumpLimit(env, "guest:global");
    if (globalLimit.count > limits.globalPrints)
      return tooMany(
        `Batas ${limits.globalPrints} cetak mandiri per jam untuk seluruh mesin sudah tercapai. Coba lagi nanti atau minta petugas piket.`
      );

    // "Umum / Kelas" bukan ekstrakurikuler terdaftar: tidak memotong kuota.
    const ekstra = await env.DB.prepare(
      "SELECT * FROM ekstra WHERE lower(nama) = lower(?)"
    )
      .bind(ekstraNama)
      .first();
    const labelEkstra = ekstra ? ekstra.nama : "Umum / Kelas";

    const extMatch = /\.([a-z0-9]+)$/i.exec(file.name || "");
    const fileKey = `${crypto.randomUUID()}${
      extMatch ? "." + extMatch[1].toLowerCase() : ""
    }`;

    await env.FILES.put(fileKey, await file.arrayBuffer(), {
      httpMetadata: {
        contentType: file.type || "application/octet-stream",
      },
    });

    await env.DB.prepare(
      "UPDATE settings SET value = CAST(CAST(value AS INTEGER) + 1 AS TEXT) WHERE key = 'counter'"
    ).run();
    const counterRow = await env.DB.prepare(
      "SELECT value FROM settings WHERE key = 'counter'"
    ).first();
    const counter = Number(counterRow?.value || 1);

    const at = nowISO();
    const id = crypto.randomUUID();

    await env.DB.prepare(
      `INSERT INTO requests (id, kode, nama, ekstra, lembar, kertas, warna, catatan, status, created_at, started_at, finished_at, petugas, mode, nis, kelas, keperluan, file_name, file_key, file_size, file_type)
       VALUES (?, ?, ?, ?, ?, ?, ?, '', 'selesai', ?, ?, ?, NULL, 'mandiri', ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        id,
        `M${String(counter).padStart(3, "0")}`,
        nama,
        labelEkstra,
        lembar,
        kertas,
        warna,
        at,
        at,
        at,
        nis,
        kelas,
        keperluan,
        file.name,
        fileKey,
        file.size,
        file.type
      )
      .run();

    if (ekstra)
      await env.DB.prepare(
        "UPDATE ekstra SET terpakai = terpakai + ? WHERE id = ?"
      )
        .bind(lembar, ekstra.id)
        .run();

    // Bersihkan penghitung lama sesekali agar tabel tetap kecil.
    if (Math.random() < 0.05)
      await env.DB.prepare("DELETE FROM access_limits WHERE window_start < ?")
        .bind(new Date(Date.now() - 24 * GUEST_WINDOW_MS).toISOString())
        .run();

    return json({
      id,
      kode: `M${String(counter).padStart(3, "0")}`,
      nama,
      ekstra: labelEkstra,
      nis,
      kelas,
      keperluan,
      lembar,
      kertas,
      warna,
      status: "selesai",
      mode: "mandiri",
      createdAt: at,
      finishedAt: at,
      file: {
        name: file.name,
        storedName: fileKey,
        size: file.size,
        type: file.type,
      },
    });
  }

  /* ----------------------------------------------------- aksi petugas */
  const action = path.match(/^\/api\/requests\/([^/]+)\/(start|finish|reject)$/);
  if (action && method === "POST") {
    const [, id, kind] = action;
    const body = await request.json().catch(() => ({}));
    const row = await env.DB.prepare("SELECT * FROM requests WHERE id = ?")
      .bind(id)
      .first();
    if (!row) return bad("Antrean tidak ditemukan.", 404);

    if (kind === "start") {
      const petugas = String(body?.petugas || row.petugas || "").trim() || null;
      await env.DB.prepare(
        "UPDATE requests SET status = 'dicetak', started_at = ?, petugas = ? WHERE id = ?"
      )
        .bind(nowISO(), petugas, id)
        .run();
    } else if (kind === "finish") {
      const petugas = String(body?.petugas || "").trim();
      if (!petugas)
        return bad("Pilih Petugas Jaga Hari Ini di header terlebih dahulu.");
      const accessLogId = String(body?.accessLogId || "").trim();
      const stmts = [
        env.DB.prepare(
          "UPDATE requests SET status = 'selesai', finished_at = ?, petugas = ? WHERE id = ?"
        ).bind(nowISO(), petugas, id),
        env.DB.prepare(
          "UPDATE ekstra SET terpakai = terpakai + ? WHERE nama = ?"
        ).bind(row.lembar, row.ekstra),
      ];
      // Setiap dokumen selesai menambah hitungan pada log akses sesi petugas.
      if (accessLogId)
        stmts.push(
          env.DB.prepare(
            "UPDATE admin_access_logs SET total_dokumen_dicetak = total_dokumen_dicetak + 1 WHERE id = ?"
          ).bind(accessLogId)
        );
      await env.DB.batch(stmts);
    } else {
      const alasan = String(body?.alasan || "").trim();
      if (!alasan) return bad("Alasan penolakan wajib diisi.");
      const petugas = String(body?.petugas || row.petugas || "").trim() || null;
      await env.DB.prepare(
        "UPDATE requests SET status = 'ditolak', alasan_tolak = ?, petugas = ? WHERE id = ?"
      )
        .bind(alasan, petugas, id)
        .run();
    }

    const updated = await env.DB.prepare("SELECT * FROM requests WHERE id = ?")
      .bind(id)
      .first();
    return json(mapRequest(updated));
  }

  /* ------------------------------------------------------------ berkas */
  if (path.startsWith("/api/files/") && method === "GET") {
    const key = decodeURIComponent(path.slice("/api/files/".length));
    const obj = await env.FILES.get(key);
    if (!obj) return bad("File tidak ditemukan.", 404);

    const meta = await env.DB.prepare(
      "SELECT file_name, file_type FROM requests WHERE file_key = ?"
    )
      .bind(key)
      .first();

    const headers = new Headers();
    headers.set(
      "content-type",
      meta?.file_type || obj.httpMetadata?.contentType || "application/octet-stream"
    );
    headers.set(
      "content-disposition",
      `inline; filename="${encodeURIComponent(meta?.file_name || "dokumen")}"`
    );
    headers.set("cache-control", "private, max-age=60");
    return new Response(obj.body, { headers });
  }

  /* ----------------------------------------------------------- petugas */
  if (path === "/api/petugas" && method === "POST") {
    await ensureDb(env);
    const settings = await getSettings(env);
    const auth = await adminAuth(request, env, settings);
    if (!auth.ok) return bad("PIN Admin salah atau sesi tidak valid.", 401);

    const body = await request.json().catch(() => ({}));
    const nama = String(body?.nama || "").trim();
    const nis = String(body?.nis || "").trim();
    const kelas = String(body?.kelas || "").trim();
    const jabatan = String(body?.jabatan || "").trim() || "-";
    if (!nama) return bad("Nama petugas wajib diisi.");
    if (!/^\d{3,20}$/.test(nis))
      return bad("NIS wajib berupa angka (3–20 digit).");
    if (!kelas) return bad("Kelas wajib diisi.");

    const dup = await env.DB.prepare(
      "SELECT id FROM petugas WHERE lower(nama) = lower(?) OR nis = ?"
    )
      .bind(nama, nis)
      .first();
    if (dup) return bad("Nama atau NIS petugas sudah terdaftar.");

    const row = { id: crypto.randomUUID(), nama, nis, kelas, jabatan };
    await env.DB.prepare(
      "INSERT INTO petugas (id, nama, nis, kelas, jabatan, created_at) VALUES (?, ?, ?, ?, ?, ?)"
    )
      .bind(row.id, row.nama, row.nis, row.kelas, row.jabatan, nowISO())
      .run();
    return json(row);
  }

  /* -------------------------------------------- import massal pengurus */
  if (path === "/api/petugas/bulk" && method === "POST") {
    await ensureDb(env);
    const settings = await getSettings(env);
    const auth = await adminAuth(request, env, settings);
    if (!auth.ok) return bad("PIN Admin salah atau sesi tidak valid.", 401);

    const body = await request.json().catch(() => ({}));
    const text = String(body?.text || "").trim();
    if (!text) return bad("Tempel daftar pengurus terlebih dahulu.");

    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(0, 500);

    const existing = await env.DB.prepare(
      "SELECT lower(nama) AS nama, nis FROM petugas"
    ).all();
    const knownNama = new Set(
      (existing.results || []).map((r) => r.nama)
    );
    const knownNis = new Set(
      (existing.results || []).map((r) => String(r.nis || "")).filter(Boolean)
    );

    let added = 0;
    let skipped = 0;

    for (const line of lines) {
      const cells = line
        .split(/\s*[|\t]\s*/)
        .map((c) => c.trim())
        .filter(Boolean);

      const nama = cells[0] || "";
      const nis = (cells[1] || "").replace(/\D/g, "");
      const kelas = cells[2] || "-";
      const jabatan = cells[3] || "-";
      if (!nama) {
        skipped += 1;
        continue;
      }
      if (knownNama.has(nama.toLowerCase()) || (nis && knownNis.has(nis))) {
        skipped += 1;
        continue;
      }

      await env.DB.prepare(
        "INSERT INTO petugas (id, nama, nis, kelas, jabatan, created_at) VALUES (?, ?, ?, ?, ?, ?)"
      )
        .bind(crypto.randomUUID(), nama, nis, kelas, jabatan, nowISO())
        .run();

      knownNama.add(nama.toLowerCase());
      if (nis) knownNis.add(nis);
      added += 1;
    }

    if (!added)
      return bad(
        "Tidak ada baris valid yang bisa disimpan. Format: Nama | NIS | Kelas | Sekbid."
      );
    return json({ ok: true, added, skipped });
  }

  const delPetugas = path.match(/^\/api\/petugas\/([^/]+)$/);
  if (delPetugas && method === "DELETE") {
    await ensureDb(env);
    const settings = await getSettings(env);
    const auth = await adminAuth(request, env, settings);
    if (!auth.ok) return bad("PIN Admin salah atau sesi tidak valid.", 401);

    const res = await env.DB.prepare("DELETE FROM petugas WHERE id = ?")
      .bind(delPetugas[1])
      .run();
    if (!res.meta?.changes) return bad("Petugas tidak ditemukan.", 404);
    return json({ ok: true });
  }

  /* ------------------------------------------------------------ ekstra */
  if (path === "/api/ekstra" && method === "POST") {
    await ensureDb(env);
    const settings = await getSettings(env);
    const auth = await adminAuth(request, env, settings);
    if (!auth.ok) return bad("PIN Admin salah atau sesi tidak valid.", 401);

    const body = await request.json().catch(() => ({}));
    const nama = String(body?.nama || "").trim();
    const batas = Number(body?.batasKuota ?? 100);
    if (!nama) return bad("Nama ekstra wajib diisi.");
    if (!Number.isFinite(batas) || batas < 0) return bad("Batas kuota tidak valid.");

    const dup = await env.DB.prepare(
      "SELECT id FROM ekstra WHERE lower(nama) = lower(?)"
    )
      .bind(nama)
      .first();
    if (dup) return bad("Ekstra sudah terdaftar.");

    const row = { id: crypto.randomUUID(), nama, batasKuota: batas };
    await env.DB.prepare(
      "INSERT INTO ekstra (id, nama, batas, terpakai, created_at) VALUES (?, ?, ?, 0, ?)"
    )
      .bind(row.id, row.nama, Math.round(batas), nowISO())
      .run();
    return json({ ...row, terpakai: 0 });
  }

  const ekstraRoute = path.match(/^\/api\/ekstra\/([^/]+)(\/reset)?$/);
  if (ekstraRoute) {
    await ensureDb(env);
    const settings = await getSettings(env);
    const auth = await adminAuth(request, env, settings);
    if (!auth.ok) return bad("PIN Admin salah atau sesi tidak valid.", 401);

    const id = ekstraRoute[1];
    const isReset = !!ekstraRoute[2];
    const row = await env.DB.prepare("SELECT * FROM ekstra WHERE id = ?")
      .bind(id)
      .first();
    if (!row) return bad("Ekstra tidak ditemukan.", 404);

    if (isReset && method === "POST") {
      await env.DB.prepare("UPDATE ekstra SET terpakai = 0 WHERE id = ?")
        .bind(id)
        .run();
      return json({ ...row, terpakai: 0 });
    }

    if (method === "PATCH") {
      const body = await request.json().catch(() => ({}));
      let nama = row.nama;
      let batas = row.batas;

      if (body?.batasKuota !== undefined) {
        const b = Number(body.batasKuota);
        if (!Number.isFinite(b) || b < 0) return bad("Batas kuota tidak valid.");
        batas = Math.round(b);
      }
      if (body?.nama !== undefined) {
        const n = String(body.nama).trim();
        if (!n) return bad("Nama ekstra wajib diisi.");
        const dup = await env.DB.prepare(
          "SELECT id FROM ekstra WHERE lower(nama) = lower(?) AND id <> ?"
        )
          .bind(n, id)
          .first();
        if (dup) return bad("Ekstra sudah terdaftar.");
        nama = n;
      }

      await env.DB.prepare("UPDATE ekstra SET nama = ?, batas = ? WHERE id = ?")
        .bind(nama, batas, id)
        .run();
      return json({ ...row, nama, batasKuota: batas });
    }

    if (method === "DELETE") {
      await env.DB.prepare("DELETE FROM ekstra WHERE id = ?").bind(id).run();
      return json({ ok: true });
    }
  }

  /* -------------------------------- reset data uji (khusus Super Admin) */
  if (path === "/api/admin/super/reset" && method === "POST") {
    await ensureDb(env);
    const token = String(request.headers.get("x-access-token") || "");
    const su = token
      ? await env.DB.prepare(
          "SELECT id FROM admin_access_logs WHERE token = ? AND tipe_akses = 'SUPER_ADMIN' AND waktu_keluar IS NULL"
        )
          .bind(token)
          .first()
      : null;
    if (!su)
      return bad("Hanya sesi Super Admin yang boleh mereset data uji.", 403);

    // Hapus juga file R2 milik pengajuan agar tidak jadi sampah penyimpanan.
    const { results } = await env.DB.prepare(
      "SELECT file_key FROM requests WHERE file_key IS NOT NULL"
    ).all();
    for (const r of results || []) {
      if (r.file_key) await env.FILES.delete(r.file_key).catch(() => {});
    }

    const del = await env.DB.prepare("DELETE FROM requests").run();
    await env.DB.batch([
      env.DB.prepare("UPDATE ekstra SET terpakai = 0"),
      env.DB.prepare("UPDATE settings SET value = '0' WHERE key = 'counter'"),
      // Semua log ikut dibersihkan; hanya sesi Super Admin yang sedang aktif
      // dipertahankan agar sesi ini tidak terputus.
      env.DB.prepare("DELETE FROM admin_access_logs WHERE id <> ?").bind(su.id),
    ]);

    return json({ ok: true, deletedRequests: del.meta?.changes || 0 });
  }

  /* ------------------------------------------------- pengaturan & akses */
  if (path === "/api/settings" && method === "GET") {
    const settings = await getSettings(env);
    const given = String(url.searchParams.get("pin") || "");
    const isAdminPin = given === String(settings.admin_pin);
    const isSuperPin =
      given === String(settings.super_admin_pin || DEFAULT_SUPER_PIN);
    if (!isAdminPin && !isSuperPin)
      return bad("PIN Admin salah.", 401);

    const limits = await guestLimits(env);
    return json({
      kunciMeja: settings.qr_access_key,
      guestLimits: {
        ipPrints: limits.ipPrints,
        ipBytesMb: limits.ipBytesMb,
        globalPrints: limits.globalPrints,
      },
    });
  }

  if (path === "/api/settings" && method === "POST") {
    const body = await request.json().catch(() => ({}));
    const settings = await getSettings(env);
    const given = String(body?.pinAdmin || "");
    const isAdminPin = given === String(settings.admin_pin);
    const isSuperPin =
      given === String(settings.super_admin_pin || DEFAULT_SUPER_PIN);
    if (!isAdminPin && !isSuperPin)
      return bad("PIN Admin salah.", 401);

    if (body?.newPinAdmin !== undefined) {
      if (!isAdminPin)
        return bad(
          "Hanya PIN Admin utama yang bisa mengubah PIN Pengurus OSIS.",
          403
        );
      if (!/^\d{4,8}$/.test(String(body.newPinAdmin)))
        return bad("PIN Admin harus 4–8 angka.");
      await setSetting(env, "admin_pin", String(body.newPinAdmin));
    }
    if (body?.newSuperPin !== undefined) {
      if (!/^\d{4,8}$/.test(String(body.newSuperPin)))
        return bad("Master PIN Super Admin harus 4–8 angka.");
      await setSetting(env, "super_admin_pin", String(body.newSuperPin));
    }
    if (body?.newKunciMeja !== undefined) {
      const kunci = String(body.newKunciMeja).trim().toLowerCase();
      if (!/^[a-z0-9-]{4,32}$/.test(kunci))
        return bad("Kunci QR 4–32 karakter (huruf kecil, angka, tanda -).");
      await setSetting(env, "qr_access_key", kunci);
    }
    if (body?.guestLimits !== undefined) {
      const next = body.guestLimits || {};
      const ipPrints = clampInt(next.ipPrints, GUEST_DEFAULT_IP_PRINTS, 1, 10000);
      const ipBytesMb = clampInt(
        next.ipBytesMb,
        GUEST_DEFAULT_IP_BYTES_MB,
        1,
        20000
      );
      const globalPrints = clampInt(
        next.globalPrints,
        GUEST_DEFAULT_GLOBAL_PRINTS,
        1,
        20000
      );
      if (globalPrints < ipPrints)
        return bad(
          "Batas semua jaringan tidak boleh lebih kecil dari batas per IP."
        );
      await env.DB.batch([
        env.DB.prepare(
          "INSERT INTO settings (key, value) VALUES ('guest_ip_prints', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
        ).bind(String(ipPrints)),
        env.DB.prepare(
          "INSERT INTO settings (key, value) VALUES ('guest_ip_bytes_mb', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
        ).bind(String(ipBytesMb)),
        env.DB.prepare(
          "INSERT INTO settings (key, value) VALUES ('guest_global_prints', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
        ).bind(String(globalPrints)),
      ]);
    }

    const after = await getSettings(env);
    const limits = await guestLimits(env);
    return json({
      ok: true,
      kunciMeja: after.qr_access_key,
      guestLimits: {
        ipPrints: limits.ipPrints,
        ipBytesMb: limits.ipBytesMb,
        globalPrints: limits.globalPrints,
      },
    });
  }

  if (path === "/api/settings/reset-key" && method === "POST") {
    const body = await request.json().catch(() => ({}));
    const settings = await getSettings(env);
    if (String(body?.pinAdmin || "") !== String(settings.admin_pin))
      return bad("PIN Admin salah.", 401);
    const kunci = `meja-${hex(3)}`;
    await setSetting(env, "qr_access_key", kunci);
    return json({ ok: true, kunciMeja: kunci });
  }

  /* --------------------------------------------------------- heartbeat PC */
  if (path === "/api/admin/heartbeat" && method === "POST") {
    const settings = await getSettings(env);
    const auth = await adminAuth(request, env, settings);
    if (!auth.ok) return bad("PIN Admin salah.", 401);

    const at = nowISO();
    const row = await env.DB.prepare("SELECT * FROM printer WHERE id = 1").first();
    const manual = Number(row?.status_manual) === 1;
    const watcherFresh =
      row?.last_heartbeat &&
      Date.now() - (Date.parse(row.last_heartbeat) || 0) < PC_STALE_MS;

    // Heartbeat dari dashboard = bukti PC utama hidup. Selama petugas tidak
    // memilih status manual dan watcher lokal tidak sedang melapor, printer
    // dianggap online dan siap cetak.
    if (!manual && !watcherFresh) {
      await env.DB.prepare(
        "UPDATE printer SET status_koneksi = 'online', kondisi_fisik = 'ready', status_detail = 'Terhubung dengan PC utama', last_heartbeat = ?, pc_last_seen = ? WHERE id = 1 AND status_manual = 0"
      )
        .bind(at, at)
        .run();
    } else {
      await env.DB.prepare("UPDATE printer SET pc_last_seen = ? WHERE id = 1")
        .bind(at)
        .run();
    }

    const after = await env.DB.prepare("SELECT * FROM printer WHERE id = 1").first();
    return json({ ok: true, pc_last_seen: at, printer: mapPrinter(after) });
  }

  /* ------------------------------------ status & nama printer (petugas) */
  if (path === "/api/admin/printer" && method === "POST") {
    const settings = await getSettings(env);
    const auth = await adminAuth(request, env, settings);
    if (!auth.ok) return bad("PIN Admin salah.", 401);

    const body = await request.json().catch(() => ({}));
    const at = nowISO();

    if (body?.status !== undefined) {
      const status = String(body.status);
      if (status === "online") {
        // Kembali ke mode otomatis: heartbeat berikutnya menjaga status online.
        await env.DB.prepare(
          "UPDATE printer SET status_koneksi = 'online', kondisi_fisik = 'ready', status_detail = 'Siap cetak — dikonfirmasi petugas', status_manual = 0, last_heartbeat = ?, pc_last_seen = ? WHERE id = 1"
        )
          .bind(at, at)
          .run();
      } else if (status === "kendala") {
        await env.DB.prepare(
          "UPDATE printer SET status_koneksi = 'online', kondisi_fisik = 'error', status_detail = 'Kendala kertas / tinta — ditandai petugas', status_manual = 1, last_heartbeat = ?, pc_last_seen = ? WHERE id = 1"
        )
          .bind(at, at)
          .run();
      } else if (status === "offline") {
        await env.DB.prepare(
          "UPDATE printer SET status_koneksi = 'offline', kondisi_fisik = 'ready', status_detail = 'Printer ditutup oleh petugas', status_manual = 1, last_heartbeat = ?, pc_last_seen = ? WHERE id = 1"
        )
          .bind(at, at)
          .run();
      } else {
        return bad("Status printer tidak dikenal.");
      }
    }

    if (body?.namaPrinter !== undefined) {
      const nama = String(body.namaPrinter).trim().slice(0, 80);
      if (!nama) return bad("Nama printer tidak boleh kosong.");
      await env.DB.prepare("UPDATE printer SET nama_printer = ? WHERE id = 1")
        .bind(nama)
        .run();
    }

    const after = await env.DB.prepare("SELECT * FROM printer WHERE id = 1").first();
    return json({ ok: true, printer: mapPrinter(after) });
  }

  /* ------------------------------------------------------- webhook printer */
  if (path === "/api/printer-webhook" && method === "POST") {
    const secret = String(request.headers.get("x-webhook-secret") || "");
    const expected = env.PRINTER_WEBHOOK_SECRET || "rahasia-osis-123";
    if (secret !== expected) return bad("Secret webhook tidak valid.", 401);

    const body = await request.json().catch(() => ({}));
    if (typeof body?.is_connected !== "boolean")
      return bad("Field is_connected wajib berupa boolean.");

    const detail = String(body?.status_detail || "").trim();
    const kondisi = body.is_connected
      ? "ready"
      : /kendala|error|paper|tinta|ink|macet|hardware|jam/i.test(detail)
      ? "error"
      : "not_ready";

    const printer = {
      nama_printer: String(body?.printer_name || "").trim() || "Printer tidak terdeteksi",
      status_koneksi: body.is_connected ? "online" : "offline",
      kondisi_fisik: kondisi,
      status_detail: detail,
      last_heartbeat: nowISO(),
    };

    await env.DB.prepare(
      `UPDATE printer SET nama_printer = ?, status_koneksi = ?, kondisi_fisik = ?, status_detail = ?, last_heartbeat = ? WHERE id = 1`
    )
      .bind(
        printer.nama_printer,
        printer.status_koneksi,
        printer.kondisi_fisik,
        printer.status_detail,
        printer.last_heartbeat
      )
      .run();

    return json({ ok: true, printer });
  }

  return bad("Endpoint tidak ditemukan.", 404);
}
