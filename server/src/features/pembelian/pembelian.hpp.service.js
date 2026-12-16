// Pembelian › HPP Bulanan (tahap G): rincian hitungan HPP per stok opname, sama persis dengan jurnal
// "HPP bulanan" yang dibuat sinkron. Sebelum buku dimulai, hitungannya pratinjau sejak 1 November 2026
// (sama dengan pratinjau jurnal otomatis). Hanya membaca; tidak menulis apa pun.
import { pool } from "../../shared/db/pool.js";
import { hariIni as hariIniJakarta } from "../penomoran/penomoran.service.js";
import { muatPemetaan } from "../jurnal-otomatis/pemetaan.service.js";
import { RENTANG_PRATINJAU } from "../jurnal-otomatis/pratinjau.service.js";
import { ambilKejadianBuku } from "../jurnal-otomatis/sinkron.service.js";
import { hitungPembelian, pembelianSiap } from "./pembelian.jurnal.js";

const JENIS_HPP = new Set(["opname_bukan_akhir_bulan", "opname_tanpa_harga", "opname_awal_tidak_ada", "bulan_tanpa_opname", "hpp_minus"]);

export async function hppBulanan({ hariIni = hariIniJakarta() } = {}) {
  const { rows } = await pool.query("select to_char(mulai_periode, 'YYYY-MM-DD') as mulai from perusahaan");
  const mulai = rows[0].mulai;
  const pemetaan = await muatPemetaan();
  if (!pembelianSiap(pemetaan)) {
    return { keadaan: "belum_aktif", pesan: "Jurnal otomatis pembelian belum aktif: pembaruan database (migrasi 009) belum dipasang. Laporkan ke Lutfi." };
  }
  const pratinjau = hariIni < mulai;
  const dari = pratinjau ? RENTANG_PRATINJAU.dari : mulai;
  const { data, cekGagal } = await ambilKejadianBuku(dari, hariIni);
  if (cekGagal.length) return { keadaan: "cek_gagal", diperbarui: data.generated_at, cek_gagal: cekGagal };
  const h = hitungPembelian(data, { mulaiBuku: dari, pemetaan });
  return {
    keadaan: "siap",
    pratinjau,
    dari,
    mulai,
    diperbarui: data.generated_at,
    cek_gagal: [],
    masalah: h.masalah,
    bulan: [...(h.hpp ?? [])].reverse(),
    peringatan: h.peringatan.filter((p) => JENIS_HPP.has(p.jenis)),
  };
}
