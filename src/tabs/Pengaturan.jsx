import React, { useEffect, useState } from "react";
import { api } from "../api.js";
import {
  Badge,
  Button,
  Card,
  Empty,
  Field,
  Notice,
  Progress,
  SectionTitle,
} from "../ui.jsx";
import { quotaState } from "../utils.js";
import { pemohonOrigin } from "../hostRouting.js";

export default function Pengaturan({
  state,
  toast,
  adminPin,
  auth,
  onPinChange,
  canChangePin = true,
  isSuper = false,
}) {
  const [piket, setPiket] = useState({
    nama: "",
    nis: "",
    kelas: "",
    jabatan: "",
  });
  const [bulkText, setBulkText] = useState("");
  const [savingBulk, setSavingBulk] = useState(false);
  const [ekstraBaru, setEkstraBaru] = useState({ nama: "", batasKuota: 100 });
  const [draftBatas, setDraftBatas] = useState({});
  const [draftNama, setDraftNama] = useState({});
  const [editId, setEditId] = useState(null);
  const [superPinBaru, setSuperPinBaru] = useState({ pin: "", ulang: "" });
  const [savingSuperPin, setSavingSuperPin] = useState(false);
  const [guestLimit, setGuestLimit] = useState({
    ipPrints: "",
    ipBytesMb: "",
    globalPrints: "",
  });
  const [savingLimits, setSavingLimits] = useState(false);
  const [pinBaru, setPinBaru] = useState({ pin: "", ulang: "" });
  const [savingPin, setSavingPin] = useState(false);
  const [resettingKey, setResettingKey] = useState(false);

  const kunciMeja = state.settings.kunciMeja;

  // Muat batas Cetak Mandiri aktif dari server saat panel dibuka.
  useEffect(() => {
    let alive = true;
    api
      .getSettings(adminPin)
      .then((res) => {
        if (!alive) return;
        const g = res.guestLimits || {};
        setGuestLimit({
          ipPrints: String(g.ipPrints ?? 150),
          ipBytesMb: String(g.ipBytesMb ?? 500),
          globalPrints: String(g.globalPrints ?? 300),
        });
      })
      .catch((err) => alive && toast(err.message, "danger"));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adminPin]);

  /* --------------------------------------------------------------- petugas */
  const addPetugas = async (e) => {
    e.preventDefault();
    try {
      await api.addPetugas(auth, piket);
      toast(`${piket.nama} ditambahkan ke daftar piket.`, "success");
      setPiket({ nama: "", nis: "", kelas: "", jabatan: "" });
    } catch (err) {
      toast(err.message, "danger");
    }
  };

  const importPetugas = async (e) => {
    e.preventDefault();
    if (!bulkText.trim())
      return toast("Tempel daftar pengurus terlebih dahulu.", "danger");
    setSavingBulk(true);
    try {
      const res = await api.bulkPetugas(auth, bulkText);
      toast(
        `${res.added} pengurus ditambahkan${
          res.skipped ? `, ${res.skipped} baris dilewati` : ""
        }.`,
        "success"
      );
      setBulkText("");
    } catch (err) {
      toast(err.message, "danger");
    } finally {
      setSavingBulk(false);
    }
  };

  const delPetugas = async (p) => {
    try {
      await api.delPetugas(auth, p.id);
      toast(`${p.nama} dihapus dari daftar piket.`, "info");
    } catch (err) {
      toast(err.message, "danger");
    }
  };

  /* ----------------------------------------------------------------- ekstra */
  const addEkstra = async (e) => {
    e.preventDefault();
    try {
      await api.addEkstra(auth, ekstraBaru);
      toast(`Ekstra ${ekstraBaru.nama} ditambahkan.`, "success");
      setEkstraBaru({ nama: "", batasKuota: 100 });
    } catch (err) {
      toast(err.message, "danger");
    }
  };

  const startEdit = (item) => {
    setDraftNama((d) => ({ ...d, [item.id]: item.nama }));
    setDraftBatas((d) => ({ ...d, [item.id]: item.batasKuota }));
    setEditId(item.id);
  };

  const saveEkstra = async (e, item) => {
    e?.preventDefault?.();
    const nama = String(draftNama[item.id] ?? item.nama).trim();
    const value = Number(draftBatas[item.id] ?? item.batasKuota);
    if (!nama) return toast("Nama ekstra wajib diisi.", "danger");

    try {
      await api.updateEkstra(auth, item.id, { nama, batasKuota: value });
      setDraftBatas((d) => {
        const next = { ...d };
        delete next[item.id];
        return next;
      });
      setDraftNama((d) => {
        const next = { ...d };
        delete next[item.id];
        return next;
      });
      setEditId(null);
      toast(`Ekstra ${nama} diperbarui (kuota ${value} lembar).`, "success");
    } catch (err) {
      toast(err.message, "danger");
    }
  };

  const resetPemakaian = async (item) => {
    try {
      await api.resetEkstra(auth, item.id);
      toast(`Pemakaian ${item.nama} direset ke 0.`, "info");
    } catch (err) {
      toast(err.message, "danger");
    }
  };

  const delEkstra = async (item) => {
    const yes = window.confirm(
      `Hapus ekstra ${item.nama}? Dropdown pemohon dan buku tamu langsung ikut berubah.`
    );
    if (!yes) return;
    try {
      await api.delEkstra(auth, item.id);
      if (editId === item.id) setEditId(null);
      toast(`Ekstra ${item.nama} dihapus.`, "info");
    } catch (err) {
      toast(err.message, "danger");
    }
  };

  /* ------------------------------------------------------------- PIN & kunci */
  const savePin = async (e) => {
    e.preventDefault();
    if (!/^\d{4,8}$/.test(pinBaru.pin))
      return toast("PIN Admin harus 4–8 angka.", "danger");
    if (pinBaru.pin !== pinBaru.ulang)
      return toast("Konfirmasi PIN tidak sama.", "danger");

    setSavingPin(true);
    try {
      await api.saveSettings({ pinAdmin: adminPin, newPinAdmin: pinBaru.pin });
      onPinChange(pinBaru.pin);
      setPinBaru({ pin: "", ulang: "" });
      toast("PIN Admin berhasil diubah.", "success");
    } catch (err) {
      toast(err.message, "danger");
    } finally {
      setSavingPin(false);
    }
  };

  const saveGuestLimits = async (e) => {
    e.preventDefault();
    const payload = {
      ipPrints: Number(guestLimit.ipPrints),
      ipBytesMb: Number(guestLimit.ipBytesMb),
      globalPrints: Number(guestLimit.globalPrints),
    };
    if (
      !Number.isFinite(payload.ipPrints) ||
      !Number.isFinite(payload.ipBytesMb) ||
      !Number.isFinite(payload.globalPrints) ||
      payload.ipPrints < 1 ||
      payload.ipBytesMb < 1 ||
      payload.globalPrints < 1
    )
      return toast("Semua batas harus angka lebih dari 0.", "danger");
    if (payload.globalPrints < payload.ipPrints)
      return toast(
        "Batas semua jaringan tidak boleh lebih kecil dari batas per IP.",
        "danger"
      );

    setSavingLimits(true);
    try {
      const res = await api.saveSettings({
        pinAdmin: adminPin,
        guestLimits: payload,
      });
      const g = res.guestLimits || payload;
      setGuestLimit({
        ipPrints: String(g.ipPrints),
        ipBytesMb: String(g.ipBytesMb),
        globalPrints: String(g.globalPrints),
      });
      toast("Batas Cetak Mandiri disimpan. Berlaku langsung.", "success");
    } catch (err) {
      toast(err.message, "danger");
    } finally {
      setSavingLimits(false);
    }
  };

  const saveSuperPin = async (e) => {
    e.preventDefault();
    if (!/^\d{4,8}$/.test(superPinBaru.pin))
      return toast("Master PIN Super Admin harus 4–8 angka.", "danger");
    if (superPinBaru.pin !== superPinBaru.ulang)
      return toast("Konfirmasi Master PIN tidak sama.", "danger");

    setSavingSuperPin(true);
    try {
      await api.saveSettings({
        pinAdmin: adminPin,
        newSuperPin: superPinBaru.pin,
      });
      setSuperPinBaru({ pin: "", ulang: "" });
      toast("Master PIN Super Admin berhasil diubah.", "success");
    } catch (err) {
      toast(err.message, "danger");
    } finally {
      setSavingSuperPin(false);
    }
  };

  const resetKunci = async () => {
    setResettingKey(true);
    try {
      const res = await api.resetKey(adminPin);
      toast(`Kunci QR baru: ${res.kunciMeja}. Cetak ulang QR meja.`, "success");
    } catch (err) {
      toast(err.message, "danger");
    } finally {
      setResettingKey(false);
    }
  };

  const copyKunci = async () => {
    try {
      await navigator.clipboard.writeText(kunciMeja);
      toast("Kunci QR disalin.", "success");
    } catch {
      toast("Tidak bisa menyalin otomatis, salin manual.", "info");
    }
  };

  return (
    <div className="page page-wide">
      <div className="page-head">
        <div>
          <p className="eyebrow">Menu admin</p>
          <h1>Pengaturan Sistem</h1>
          <p className="lede">
            Kelola daftar ekstrakurikuler, petugas piket, kuota kertas, PIN Admin, dan kunci QR meja.
          </p>
        </div>
      </div>

      <div className="settings-grid">
        {/* ------------------------------------------------ A. daftar ekstra */}
        <Card className="panel panel-wide" id="kelola-ekstra">
          <SectionTitle
            title="A · Kelola Daftar Ekstrakurikuler"
            desc="Daftar ini langsung mengisi dropdown Pemohon, Buku Tamu, kartu Rekap Kuota, dan filter Logbook. Kuota berkurang otomatis setiap dokumen Selesai Print."
          />

          <form onSubmit={addEkstra} className="inline-form">
            <Field label="Nama Ekstrakurikuler" tight>
              <input
                className="input"
                value={ekstraBaru.nama}
                maxLength={60}
                onChange={(e) =>
                  setEkstraBaru((s) => ({ ...s, nama: e.target.value }))
                }
                placeholder="Contoh: KIR"
                required
              />
            </Field>
            <Field label="Batas Kuota Lembar" tight>
              <input
                className="input"
                type="number"
                min={0}
                value={ekstraBaru.batasKuota}
                onChange={(e) =>
                  setEkstraBaru((s) => ({ ...s, batasKuota: e.target.value }))
                }
              />
            </Field>
            <Button type="submit" variant="dark">
              Tambah Ekstra
            </Button>
          </form>

          <p className="panel-subhead">
            Daftar Ekstra Terdaftar ({state.ekstra.length})
          </p>

          {state.ekstra.length === 0 ? (
            <Empty
              icon="🗂"
              title="Belum ada ekstra terdaftar"
              desc="Tambahkan ekstra lewat form di atas supaya dropdown pemohon dan Buku Tamu terisi."
            />
          ) : (
            <div className="table-wrap">
              <table className="table table-tight">
                <thead>
                  <tr>
                    <th>Ekstrakurikuler</th>
                    <th>Batas Kuota</th>
                    <th>Terpakai</th>
                    <th>Status</th>
                    <th>Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {state.ekstra.map((item) => {
                    const q = quotaState(item.terpakai, item.batasKuota);
                    const editing = editId === item.id;
                    const draft = draftBatas[item.id] ?? item.batasKuota;
                    const draftN = draftNama[item.id] ?? item.nama;

                    if (editing)
                      return (
                        <tr key={item.id} className="row-editing">
                          <td>
                            <input
                              className="input input-name"
                              value={draftN}
                              maxLength={60}
                              aria-label={`Nama ekstra ${item.nama}`}
                              onChange={(e) =>
                                setDraftNama((d) => ({
                                  ...d,
                                  [item.id]: e.target.value,
                                }))
                              }
                            />
                          </td>
                          <td>
                            <input
                              className="input input-number"
                              type="number"
                              min={0}
                              aria-label={`Kuota ${item.nama}`}
                              value={draft}
                              onChange={(e) =>
                                setDraftBatas((d) => ({
                                  ...d,
                                  [item.id]: e.target.value,
                                }))
                              }
                            />
                          </td>
                          <td>
                            {item.terpakai} / {item.batasKuota}
                          </td>
                          <td>
                            <Badge tone="wait">Sedang diedit</Badge>
                          </td>
                          <td>
                            <div className="row-actions">
                              <Button
                                size="xs"
                                variant="dark"
                                onClick={(e) => saveEkstra(e, item)}
                              >
                                Simpan
                              </Button>
                              <Button
                                size="xs"
                                variant="soft"
                                onClick={() => setEditId(null)}
                              >
                                Batal
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );

                    return (
                      <tr key={item.id}>
                        <td>
                          <strong className="ekstra-nama">{item.nama}</strong>
                        </td>
                        <td>{item.batasKuota} lembar</td>
                        <td>
                          <div className="cell-quota">
                            <span>
                              {item.terpakai} / {item.batasKuota}
                            </span>
                            <Progress percent={q.percent} tone={q.tone} slim />
                          </div>
                        </td>
                        <td>
                          <Badge
                            tone={
                              q.tone === "safe"
                                ? "done"
                                : q.tone === "warning"
                                ? "wait"
                                : "reject"
                            }
                          >
                            {q.tone === "safe"
                              ? "Aman"
                              : q.tone === "warning"
                              ? "Hampir penuh"
                              : "Penuh"}
                          </Badge>
                        </td>
                        <td>
                          <div className="row-actions">
                            <Button
                              size="xs"
                              variant="soft"
                              onClick={() => startEdit(item)}
                            >
                              Edit
                            </Button>
                            <Button
                              size="xs"
                              variant="soft"
                              onClick={() => resetPemakaian(item)}
                            >
                              Reset
                            </Button>
                            <Button
                              size="xs"
                              variant="danger"
                              onClick={() => delEkstra(item)}
                            >
                              Hapus
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <p className="panel-foot">
            Pemakaian otomatis direset saat bulan berganti. Tombol Reset untuk
            reset manual di awal bulan.
          </p>
        </Card>

        {/* -------------------------------------------------- B. petugas piket */}
        <Card className="panel">
          <SectionTitle
            title="B · Petugas Piket OSIS"
            desc="Sumber dropdown pengurus di layar Check-In Petugas Jaga. Masih kosong secara bawaan — isi dengan data asli."
          />

          <p className="panel-subhead">B1 · Tambah Satuan</p>
          <form onSubmit={addPetugas} className="inline-form inline-form-wrap">
            <Field label="Nama Lengkap" tight>
              <input
                className="input"
                value={piket.nama}
                onChange={(e) =>
                  setPiket((p) => ({ ...p, nama: e.target.value }))
                }
                placeholder="Nama lengkap pengurus"
                required
              />
            </Field>
            <Field label="NIS" tight>
              <input
                className="input"
                inputMode="numeric"
                maxLength={20}
                value={piket.nis}
                onChange={(e) =>
                  setPiket((p) => ({
                    ...p,
                    nis: e.target.value.replace(/\D/g, ""),
                  }))
                }
                placeholder="12345"
                required
              />
            </Field>
            <Field label="Kelas" tight>
              <input
                className="input"
                maxLength={20}
                value={piket.kelas}
                onChange={(e) =>
                  setPiket((p) => ({ ...p, kelas: e.target.value }))
                }
                placeholder="XI DKV 2"
                required
              />
            </Field>
            <Field label="Sekbid / Jabatan" tight>
              <input
                className="input"
                value={piket.jabatan}
                onChange={(e) =>
                  setPiket((p) => ({ ...p, jabatan: e.target.value }))
                }
                placeholder="Sekbid IT"
              />
            </Field>
            <Button type="submit" variant="dark">
              Tambah
            </Button>
          </form>

          <p className="panel-subhead">B2 · Import Cepat (Paste Daftar)</p>
          <form onSubmit={importPetugas} className="bulk-form">
            <textarea
              className="input"
              rows={6}
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              placeholder={
                "Satu baris satu pengurus:\nNama Lengkap | NIS | Kelas | Sekbid\nContoh: Budi Santoso | 12345 | XI DKV 2 | Sekbid IT\n\nBoleh juga hanya daftar nama per baris, lengkapi NIS lewat Tambah Satuan."
              }
            />
            <div className="bulk-form-actions">
              <Button type="submit" variant="dark" loading={savingBulk}>
                Simpan Semua ke Daftar Piket
              </Button>
              <span className="bulk-hint">
                Pemisah kolom: tanda <code>|</code>. Baris tanpa NIS dilewati.
              </span>
            </div>
          </form>

          <div className="chips-list">
            {state.petugas.length === 0 ? (
              <Empty
                icon="👤"
                title="Daftar pengurus masih kosong"
                desc="Tambahkan satu per satu atau tempel daftar lengkap dari sekretariat."
              />
            ) : (
              state.petugas.map((p) => (
                <div key={p.id} className="petugas-chip">
                  <div className="petugas-ava">
                    {p.nama.slice(0, 1).toUpperCase()}
                  </div>
                  <div className="petugas-info">
                    <strong>{p.nama}</strong>
                    <small>
                      {[p.nis, p.kelas, p.jabatan]
                        .filter((v) => v && v !== "-")
                        .join(" • ") || "Belum ada NIS/kelas"}
                    </small>
                  </div>
                  <button
                    className="icon-btn"
                    title={`Hapus ${p.nama}`}
                    onClick={() => delPetugas(p)}
                  >
                    ✕
                  </button>
                </div>
              ))
            )}
          </div>
        </Card>

        {/* ------------------------------------------------- C. PIN & kunci QR */}
        <Card className="panel panel-wide">
          <SectionTitle
            title="C · PIN Akses & Kunci QR Meja"
            desc="PIN Pengurus OSIS dipakai untuk membuka dashboard lewat tab Petugas Piket OSIS. Kunci QR adalah pengganti PIN pengajuan dari HP siswa."
          />

          <div className="security-grid">
            <div className="key-box">
              <span className="k">Kunci QR Meja Aktif</span>
              <code className="key-value">{kunciMeja}</code>
              <span className="key-url">
                URL: <code>{`${pemohonOrigin()}/?key=${kunciMeja}`}</code>
              </span>
              <div className="key-actions">
                <Button size="sm" variant="soft" onClick={copyKunci}>
                  Salin Kunci
                </Button>
                <Button
                  size="sm"
                  variant="dark"
                  loading={resettingKey}
                  onClick={resetKunci}
                >
                  Reset Kunci
                </Button>
              </div>
              <p className="panel-foot">
                Reset membuat kunci acak baru — QR lama otomatis tidak berlaku,
                jadi cetak ulang QR yang ada di meja.
              </p>
            </div>

            <div className="pin-forms">
              <form onSubmit={savePin} className="stack-form">
                <span className="pin-form-title">PIN Pengurus OSIS</span>
                <Field
                  label="PIN Admin Baru"
                  hint="4–8 angka. Dipakai pada tab Petugas Piket OSIS."
                >
                  <input
                    className="input"
                    inputMode="numeric"
                    maxLength={8}
                    value={pinBaru.pin}
                    disabled={!canChangePin}
                    onChange={(e) =>
                      setPinBaru((p) => ({
                        ...p,
                        pin: e.target.value.replace(/\D/g, ""),
                      }))
                    }
                    placeholder="••••"
                  />
                </Field>
                <Field label="Ulangi PIN Admin Baru">
                  <input
                    className="input"
                    inputMode="numeric"
                    maxLength={8}
                    value={pinBaru.ulang}
                    disabled={!canChangePin}
                    onChange={(e) =>
                      setPinBaru((p) => ({
                        ...p,
                        ulang: e.target.value.replace(/\D/g, ""),
                      }))
                    }
                    placeholder="••••"
                  />
                </Field>
                <Button
                  type="submit"
                  variant="dark"
                  loading={savingPin}
                  disabled={!canChangePin}
                >
                  Simpan PIN Admin
                </Button>
              </form>

            </div>
          </div>

          <Notice tone="info">
            Halaman pemohon di “/” tidak menautkan ke panel ini. Bagikan hanya
            kunci QR meja, bukan PIN Admin.
          </Notice>
        </Card>

        {/* --------------------------------------- D. Master PIN Super Admin */}
        <Card className="panel panel-wide">
          <SectionTitle
            title="D · Master PIN Super Admin (Developer)"
            desc="Dipakai lewat tombol “Super Admin (Developer)” di layar login /admin. Sesi ini tercatat terpisah sebagai SUPER_ADMIN dan tidak dihitung sebagai jam piket siswa OSIS."
          />

          <div className="security-grid">
            <div className="key-box super-key-box">
              <span className="k">Identitas Super Admin</span>
              <strong className="super-name">
                Super Admin • Bikin Karya Studio × IMAJEFLIX (Arkan)
              </strong>
              <span className="key-url">
                Master PIN bawaan <code>0812</code>. Ganti sebelum dipakai di
                sekolah.
              </span>
              {isSuper ? (
                <Notice tone="warn">
                  Anda masuk sebagai Super Admin. Tombol “Hapus Data Uji Coba /
                  Reset Log” ada di banner atas.
                </Notice>
              ) : null}
            </div>

            <form onSubmit={saveSuperPin} className="stack-form">
              <span className="pin-form-title">Ganti Master PIN</span>
              <Field
                label="Master PIN Baru"
                hint="4–8 angka. Hanya untuk jalur Super Admin (Developer)."
              >
                <input
                  className="input"
                  inputMode="numeric"
                  maxLength={8}
                  value={superPinBaru.pin}
                  onChange={(e) =>
                    setSuperPinBaru((p) => ({
                      ...p,
                      pin: e.target.value.replace(/\D/g, ""),
                    }))
                  }
                  placeholder="••••"
                />
              </Field>
              <Field label="Ulangi Master PIN Baru">
                <input
                  className="input"
                  inputMode="numeric"
                  maxLength={8}
                  value={superPinBaru.ulang}
                  onChange={(e) =>
                    setSuperPinBaru((p) => ({
                      ...p,
                      ulang: e.target.value.replace(/\D/g, ""),
                    }))
                  }
                  placeholder="••••"
                />
              </Field>
              <Button type="submit" variant="dark" loading={savingSuperPin}>
                Simpan Master PIN
              </Button>
            </form>
          </div>
        </Card>

        {/* --------------------------------- E. batas Cetak Mandiri per jam */}
        <Card className="panel panel-wide">
          <SectionTitle
            title="E · Batas Cetak Mandiri per Jam"
            desc="Batas berlaku untuk Buku Tamu di PC utama. Naikkan saat acara ramai, lalu turunkan lagi sesudahnya. Dashboard memberi peringatan saat pemakaian mencapai 80%."
          />

          <form onSubmit={saveGuestLimits} className="inline-form inline-form-wrap">
            <Field
              label="Kiriman per IP / jam"
              hint="Semua meja sekolah biasanya memakai satu IP yang sama."
              tight
            >
              <input
                className="input"
                type="number"
                min={1}
                max={10000}
                value={guestLimit.ipPrints}
                onChange={(e) =>
                  setGuestLimit((g) => ({ ...g, ipPrints: e.target.value }))
                }
                required
              />
            </Field>
            <Field
              label="Ukuran file per IP / jam (MB)"
              hint="Total ukuran semua kiriman dari jaringan itu."
              tight
            >
              <input
                className="input"
                type="number"
                min={1}
                max={20000}
                value={guestLimit.ipBytesMb}
                onChange={(e) =>
                  setGuestLimit((g) => ({ ...g, ipBytesMb: e.target.value }))
                }
                required
              />
            </Field>
            <Field
              label="Kiriman semua jaringan / jam"
              hint="Batas keseluruhan mesin. Harus sama atau lebih besar dari batas per IP."
              tight
            >
              <input
                className="input"
                type="number"
                min={1}
                max={20000}
                value={guestLimit.globalPrints}
                onChange={(e) =>
                  setGuestLimit((g) => ({ ...g, globalPrints: e.target.value }))
                }
                required
              />
            </Field>
            <Button type="submit" variant="dark" loading={savingLimits}>
              Simpan Batas
            </Button>
          </form>

          <p className="panel-foot">
            Batas dihitung per jendela 1 jam. Default aman: 150 kiriman per IP,
            500 MB per IP, dan 300 kiriman untuk semua jaringan. Perubahan
            langsung dipakai tanpa deploy ulang.
          </p>
        </Card>
      </div>
    </div>
  );
}
