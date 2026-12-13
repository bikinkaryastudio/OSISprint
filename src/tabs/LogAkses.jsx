import React, { useEffect, useMemo, useState } from "react";
import { api } from "../api.js";
import {
  Badge,
  Button,
  Card,
  Empty,
  Field,
  SectionTitle,
} from "../ui.jsx";
import { dateKey, downloadAccessCSV, fmtDate, fmtTime } from "../utils.js";

/** Riwayat pembukaan dashboard admin — rekap absensi piket ruang OSIS. */
export default function LogAkses({ auth, toast }) {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tanggal, setTanggal] = useState("");
  const [nama, setNama] = useState("");

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.accessLogs(auth);
      setLogs(res.logs || []);
      setError("");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const rows = useMemo(() => {
    const q = nama.trim().toLowerCase();
    return logs
      .filter((l) => (tanggal ? dateKey(l.waktuMasuk) === tanggal : true))
      .filter((l) =>
        q
          ? l.namaPetugas.toLowerCase().includes(q) || String(l.nis).includes(q)
          : true
      )
      .sort((a, b) => new Date(b.waktuMasuk) - new Date(a.waktuMasuk));
  }, [logs, tanggal, nama]);

  const aktif = logs.filter((l) => !l.waktuKeluar).length;
  const totalDokumen = logs.reduce((s, l) => s + l.totalDokumenDicetak, 0);

  const exportCSV = () => {
    if (!rows.length) return toast("Tidak ada data untuk diekspor.", "danger");
    downloadAccessCSV(
      rows,
      `log-akses-dashboard-${dateKey(new Date().toISOString())}.csv`
    );
    toast(`${rows.length} baris log akses diekspor ke CSV.`, "success");
  };

  return (
    <div className="page page-wide">
      <div className="page-head">
        <div>
          <p className="eyebrow">Menu admin</p>
          <h1>Log Akses Dashboard</h1>
          <p className="lede">
            Riwayat pembukaan dashboard: siapa yang jaga, kapan masuk/keluar,
            dan berapa dokumen yang dicetak.
          </p>
        </div>
        <div className="head-actions">
          <Button variant="plain" onClick={load} loading={loading}>
            Muat ulang
          </Button>
          <Button variant="dark" onClick={exportCSV}>
            Export Log Akses (CSV)
          </Button>
        </div>
      </div>

      {error ? (
        <Card className="panel">
          <p className="lede">{error}</p>
        </Card>
      ) : null}

      <div className="stats">
        <Card className="stat">
          <span className="stat-label">Total Sesi</span>
          <span className="stat-value">{logs.length}</span>
          <span className="stat-note">pembukaan dashboard tercatat</span>
        </Card>
        <Card className="stat">
          <span className="stat-label">Sedang Jaga</span>
          <span className="stat-value">{aktif}</span>
          <span className="stat-note">sesi belum akhiri shift</span>
        </Card>
        <Card className="stat">
          <span className="stat-label">Dokumen Cetak</span>
          <span className="stat-value">{totalDokumen}</span>
          <span className="stat-note">dari seluruh sesi</span>
        </Card>
      </div>

      <Card className="filter-bar">
        <Field label="Tanggal" tight>
          <input
            className="input"
            type="date"
            value={tanggal}
            onChange={(e) => setTanggal(e.target.value)}
          />
        </Field>
        <Field label="Nama / NIS" tight>
          <input
            className="input"
            value={nama}
            placeholder="Cari nama atau NIS"
            onChange={(e) => setNama(e.target.value)}
          />
        </Field>
        <Button
          variant="plain"
          onClick={() => {
            setTanggal("");
            setNama("");
          }}
        >
          Reset filter
        </Button>
      </Card>

      <SectionTitle
        title="Riwayat akses"
        desc={`${rows.length} sesi ditampilkan.`}
      />

      {rows.length === 0 ? (
        <Empty
          icon="🗝️"
          title={loading ? "Memuat log akses…" : "Belum ada riwayat akses"}
          desc="Setiap check-in petugas jaga akan muncul di sini."
        />
      ) : (
        <Card pad={false} className="table-card">
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Tanggal</th>
                  <th>Jam Masuk</th>
                  <th>Jam Keluar</th>
                  <th>Nama Petugas</th>
                  <th>NIS</th>
                  <th>Kelas</th>
                  <th>Tipe Akses</th>
                  <th>Dokumen</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((l) => (
                  <tr key={l.id}>
                    <td className="cell-strong">{fmtDate(l.waktuMasuk)}</td>
                    <td className="mono">{fmtTime(l.waktuMasuk)}</td>
                    <td>
                      {l.waktuKeluar ? (
                        <span className="mono">{fmtTime(l.waktuKeluar)}</span>
                      ) : (
                        <Badge tone="done">Sedang Jaga</Badge>
                      )}
                    </td>
                    <td className="cell-strong">{l.namaPetugas}</td>
                    <td className="mono">{l.nis || "—"}</td>
                    <td>{l.kelas || "—"}</td>
                    <td>
                      {l.tipeAkses === "SUPER_ADMIN" ? (
                        <Badge tone="wait">Super Admin</Badge>
                      ) : (
                        <Badge tone="done">Via Piket OSIS</Badge>
                      )}
                    </td>
                    <td className="cell-strong">
                      {l.totalDokumenDicetak} dok
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
