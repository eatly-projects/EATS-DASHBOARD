// Pratinjau jurnal otomatis November–Desember 2026 (spec §5.3 "Uji coba Desember 2026"), termasuk jurnal
// pembelian (rancangan "Pembelian di EATS" tahap E: pratinjau November–Desember 2026).
// Hitungannya sama persis dengan sinkron (hitungJurnal), seakan buku dimulai 1 November 2026, tetapi
// TIDAK menyimpan jurnal: buku EATS dimulai 1 Januari 2027 dan saldo awalnya sudah memuat penjualan
// November–Desember dari Accurate. Yang disimpan hanya daftar rekening yang terlihat.
import { pool } from "../../shared/db/pool.js";
import { bulanTahun } from "../../shared/format.js";
import { dariSen } from "../../shared/uang.js";
import { SEGMEN_OPERASIONAL } from "./kejadian.baca.js";
import { ambilKejadianBuku, daftarBulan, hitungJurnal } from "./sinkron.service.js";

export const RENTANG_PRATINJAU = { dari: "2026-11-01", sampai: "2026-12-31" };
const TANPA = "tanpa";
// Baris yang akunnya belum ada di pemetaan; penyebabnya tertulis di daftar masalah.
const BELUM_DIPASANGKAN = "Akun belum dipasangkan (lihat masalah di atas)";

export async function pratinjau() {
  const { dari, sampai } = RENTANG_PRATINJAU;
  const { data, cekGagal } = await ambilKejadianBuku(dari, sampai);
  const h = await hitungJurnal(data, dari);

  const { rows: departemen } = await pool.query("select id, nama from departemen");
  const namaDep = new Map(departemen.map((d) => [d.id, d.nama]));
  const namaAkun = (id) => {
    const a = h.pemetaan.akunInfo.get(id);
    return a ? `${a.kode} ${a.nama}` : "—";
  };
  const kunciLini = (id) => id ?? TANPA;

  const lini = [];
  for (const s of SEGMEN_OPERASIONAL) {
    const id = h.pemetaan.segmen[s];
    if (id && !lini.some((l) => l.kunci === id)) lini.push({ kunci: id, nama: namaDep.get(id) ?? "—" });
  }
  lini.push({ kunci: TANPA, nama: "Tanpa lini bisnis" });

  const perBulan = new Map(daftarBulan(dari, sampai).map((b) => [b, new Map()]));
  for (const j of h.jurnal) {
    const akunBulan = perBulan.get(j.tanggal.slice(0, 7));
    if (!akunBulan) continue;
    for (const b of j.baris) {
      const kunciAkun = b.akun_id ?? "—";
      const ada = akunBulan.get(kunciAkun) ?? { debit: 0n, kredit: 0n, per_lini: new Map() };
      ada.debit += b.debit;
      ada.kredit += b.kredit;
      const l = ada.per_lini.get(kunciLini(b.departemen_id)) ?? { debit: 0n, kredit: 0n };
      l.debit += b.debit;
      l.kredit += b.kredit;
      ada.per_lini.set(kunciLini(b.departemen_id), l);
      akunBulan.set(kunciAkun, ada);
    }
  }
  const bulan = [...perBulan].map(([kunci, akun]) => ({
    kunci,
    nama: bulanTahun(`${kunci}-01`),
    akun: [...akun]
      .map(([id, x]) => ({
        akun_id: id === "—" ? null : id,
        akun: id === "—" ? BELUM_DIPASANGKAN : namaAkun(id),
        debit: dariSen(x.debit),
        kredit: dariSen(x.kredit),
        per_lini: Object.fromEntries([...x.per_lini].map(([k, v]) => [k, { debit: dariSen(v.debit), kredit: dariSen(v.kredit) }])),
      }))
      .sort((a, b) => a.akun.localeCompare(b.akun)),
  }));

  // Cek per dokumen: dokumen yang tagihannya di rentang ini (sama dengan cekDokumen di susun.js).
  const tagihanDiRentang = new Set(h.k.tagihan.filter((t) => !t.batal_at && t.tanggal >= dari).map((t) => t.id));
  const diperiksa = h.k.cek_dokumen.filter((c) => tagihanDiRentang.has(c.id_dokumen)).length;
  const beda = h.peringatan.filter((p) => p.jenis === "cek_dokumen").length;

  return {
    diperbarui: data.generated_at,
    dari,
    sampai,
    cek_gagal: cekGagal,
    masalah: h.masalah,
    peringatan: h.peringatan,
    lini,
    bulan,
    dokumen: { diperiksa, cocok: diperiksa - beda },
    // Cek silang pembelian (null kalau tidak ada data pembelian atau jurnal pembelian belum aktif).
    pembelian: h.pembelian.cek,
    jurnal: h.jurnal.map((j) => ({
      jenis: j.jenis,
      nomor: j.nomor,
      tanggal: j.tanggal,
      keterangan: j.keterangan,
      url_operasional: j.url_operasional,
      baris: j.baris.map((b) => ({
        akun: b.akun_id ? namaAkun(b.akun_id) : BELUM_DIPASANGKAN,
        lini: b.departemen_id ? (namaDep.get(b.departemen_id) ?? "—") : "Tanpa lini bisnis",
        debit: dariSen(b.debit),
        kredit: dariSen(b.kredit),
      })),
    })),
  };
}
