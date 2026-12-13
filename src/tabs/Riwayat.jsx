import React, { useMemo, useState } from "react";
import {
  Badge,
  Button,
  Card,
  Empty,
  Field,
  Progress,
  SectionTitle,
} from "../ui.jsx";
import {
  dateKey,
  downloadCSV,
  fmtDate,
  fmtTime,
  labelOf,
  quotaState,
  toneOf,
} from "../utils.js";

export default function Riwayat({ state, toast }) {
  const { requests, ekstra } = state;
  const [filterEkstra, setFilterEkstra] = useState("Semua");
  const [filterJalur, setFilterJalur] = useState("Semua");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const rows = useMemo(() => {
    return requests
      .filter((r) =>
        filterJalur === "Semua" ? true : (r.mode || "piket") === filterJalur
      )
      .filter((r) => (filterEkstra === "Semua" ? true : r.ekstra === filterEkstra))
      .filter((r) => {
        const key = dateKey(r.createdAt);
        if (from && key < from) return false;
        if (to && key > to) return false;
        return true;
      })
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }, [requests, filterEkstra, filterJalur, from, to]);

  const rekap = useMemo(() => {
    const map = new Map();
    for (const e of ekstra)
      map.set(e.nama, { nama: e.nama, batas: e.batasKuota, terpakai: e.terpakai, lembar: 0, transaksi: 0 });
    for (const r of requests) {
      if (r.status !== "selesai") continue;
      const item = map.get(r.ekstra) || {
        nama: r.ekstra,
        batas: 0,
        terpakai: 0,
        lembar: 0,
        transaksi: 0,
      };
      item.lembar += r.lembar;
      item.transaksi += 1;
      map.set(r.ekstra, item);
    }
    return [...map.values()].sort((a, b) => b.lembar - a.lembar);
  }, [requests, ekstra]);

  const totalSelesai = rekap.reduce((s, r) => s + r.lembar, 0);
  const terbesar = rekap[0];

  const exportCSV = () => {
    if (!rows.length) return toast("Tidak ada data untuk diekspor.", "danger");
    downloadCSV(rows, `logbook-osist-printhub-${dateKey(new Date().toISOString())}.csv`);
    toast(`${rows.length} baris logbook diekspor ke CSV.`, "success");
  };

  return (
    <div className="page page-wide">
      <div className="page-head">
        <div>
          <p className="eyebrow">Menu admin</p>
          <h1>Logbook & Rekap Kuota</h1>
          <p className="lede">
            Semua transaksi cetak tercatat — siap direkap untuk laporan pembina.
          </p>
        </div>
        <Button variant="dark" onClick={exportCSV}>
          Export ke CSV
        </Button>
      </div>

      <div className="rekap-head">
        <div className="rekap-summary glass">
          <span className="stat-label">Total lembar tercetak</span>
          <span className="stat-value">{totalSelesai}</span>
          <span className="stat-note">
            {terbesar ? `pemakai terbesar: ${terbesar.nama} (${terbesar.lembar} lbr)` : "belum ada transaksi"}
          </span>
        </div>
        <div className="rekap-grid">
          {rekap.map((r) => {
            const q = quotaState(r.terpakai, r.batas);
            return (
              <div key={r.nama} className={`rekap-item quota-${q.tone}`}>
                <div className="rekap-item-top">
                  <strong>{r.nama}</strong>
                  <span className="rekap-count">
                    {r.terpakai} / {r.batas}
                  </span>
                </div>
                <Progress percent={q.percent} tone={q.tone} />
                <span className="rekap-note">
                  {q.tone === "danger"
                    ? "Kuota penuh"
                    : q.tone === "warning"
                    ? "Pemakaian di atas 75%"
                    : "Aman"}{" "}
                  · {r.lembar} lembar tercetak
                </span>
              </div>
            );
          })}
        </div>
      </div>

      <Card className="filter-bar">
        <Field label="Jalur Layanan" tight>
          <select
            className="input"
            value={filterJalur}
            onChange={(e) => setFilterJalur(e.target.value)}
          >
            <option value="Semua">Semua jalur</option>
            <option value="piket">Via Piket OSIS</option>
            <option value="mandiri">Cetak Mandiri (Buku Tamu)</option>
          </select>
        </Field>
        <Field label="Asal Ekstra" tight>
          <select
            className="input"
            value={filterEkstra}
            onChange={(e) => setFilterEkstra(e.target.value)}
          >
            <option>Semua</option>
            {ekstra.map((e) => (
              <option key={e.id} value={e.nama}>
                {e.nama}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Dari tanggal" tight>
          <input
            className="input"
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </Field>
        <Field label="Sampai tanggal" tight>
          <input
            className="input"
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </Field>
        <Button
          variant="plain"
          onClick={() => {
            setFilterEkstra("Semua");
            setFilterJalur("Semua");
            setFrom("");
            setTo("");
          }}
        >
          Reset filter
        </Button>
      </Card>

      <SectionTitle
        title="Logbook transaksi"
        desc={`${rows.length} transaksi ditampilkan.`}
      />

      {rows.length === 0 ? (
        <Empty
          icon="🗂️"
          title="Belum ada riwayat"
          desc="Coba ubah filter ekstra atau rentang tanggal."
        />
      ) : (
        <Card pad={false} className="table-card">
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Tanggal</th>
                  <th>Jalur</th>
                  <th>Ekstra</th>
                  <th>Pemohon</th>
                  <th>File</th>
                  <th>Spesifikasi</th>
                  <th>Status</th>
                  <th>Petugas</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="mono">{r.kode}</td>
                    <td>
                      <span className="cell-strong">{fmtDate(r.createdAt)}</span>
                      <span className="cell-sub">{fmtTime(r.createdAt)}</span>
                    </td>
                    <td>
                      <span
                        className={`mode-tag ${
                          r.mode === "mandiri" ? "mode-tamu" : "mode-piket"
                        }`}
                      >
                        {r.mode === "mandiri"
                          ? "CETAK MANDIRI"
                          : "VIA PIKET OSIS"}
                      </span>
                    </td>
                    <td>
                      <span className="chip">{r.ekstra}</span>
                    </td>
                    <td>
                      <span className="cell-strong">{r.nama}</span>
                      {r.mode === "mandiri" ? (
                        <span className="cell-sub">
                          NIS {r.nis || "—"} · {r.kelas || "—"}
                        </span>
                      ) : null}
                      {r.mode === "mandiri" && r.keperluan ? (
                        <span className="cell-sub cell-keperluan">
                          “{r.keperluan}”
                        </span>
                      ) : null}
                    </td>
                    <td className="cell-file" title={r.file?.name || "-"}>
                      {r.file?.name || "-"}
                    </td>
                    <td className="cell-sub">
                      {r.lembar} lbr · {r.kertas} · {r.warna}
                    </td>
                    <td>
                      <Badge tone={toneOf(r.status)}>{labelOf(r.status)}</Badge>
                    </td>
                    <td className="cell-strong">
                      {r.mode === "mandiri"
                        ? "Cetak Mandiri"
                        : r.petugas
                        ? `Dilayani Piket: ${r.petugas}`
                        : "—"}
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
