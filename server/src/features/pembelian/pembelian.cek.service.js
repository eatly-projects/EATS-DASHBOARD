// Pembelian › Cek Pembelian (tahap E) dan Pembelian › Saldo Awal Pembelian (tahap F).
// Buku Besar EATS yang SUDAH TERSIMPAN (jurnal disetujui sampai tanggal `per`, termasuk saldo awal)
// dibandingkan dengan posisi Operasional pada tanggal yang sama (pembelian.posisi.js). Hanya membaca.
//
//   Cek Pembelian         per = tanggal pilihan (bawaan hari ini), paling awal sehari sebelum buku dimulai
//   Saldo Awal Pembelian  per = sehari sebelum buku dimulai (31 Desember 2026): angka saldo awal yang disarankan
//                         untuk Utang Usaha, Hutang Pembelian Belum Ditagih, Persediaan Bahan Baku dan Packaging,
//                         beserta rinciannya. Saldo awal tetap diisi Finance di Buku Besar › Akun Perkiraan.
import { pool } from "../../shared/db/pool.js";
import { galat } from "../../shared/http.js";
import { keSen } from "../../shared/uang.js";
import { tanggalPanjang } from "../../shared/format.js";
import { tanggalSah } from "../../shared/tanggal.js";
import { hariIni as hariIniJakarta } from "../penomoran/penomoran.service.js";
import { ambilOperasional } from "../operasional/operasional.klien.js";
import { muatPemetaan } from "../jurnal-otomatis/pemetaan.service.js";
import { ambilKejadianRentang } from "../jurnal-otomatis/sinkron.service.js";
import { bacaHutang, bacaPembelian } from "./pembelian.baca.js";
import { pembelianSiap } from "./pembelian.jurnal.js";
import { bandingkanPosisi, daftarPosisi, jumlahPosisi, posisiOperasional } from "./pembelian.posisi.js";
import { geserHari } from "./pembelian.rentang.js";

/** Baris jurnal disetujui sampai `sampai` di akun-akun ini, per akun dan dokumen Operasional. */
export async function mutasiPerDokumen(akunIds, sampai, db = pool) {
  const { rows } = await db.query(
    `select b.akun_id, b.dokumen_operasional_id, sum(b.debit)::text as debit, sum(b.kredit)::text as kredit
       from jurnal_baris b join jurnal j on j.id = b.jurnal_id and j.status = 'disetujui'
      where b.akun_id = any($1::uuid[]) and j.tanggal <= $2
      group by b.akun_id, b.dokumen_operasional_id`,
    [akunIds.filter(Boolean), sampai],
  );
  return rows.map((r) => ({ akun_id: r.akun_id, dokumen_operasional_id: r.dokumen_operasional_id, debit: keSen(r.debit), kredit: keSen(r.kredit) }));
}

const KUNCI_SALDO = ["utang_usaha", "hutang_belum_ditagih", "persediaan_bahan_baku", "persediaan_packaging"];

/**
 * Posisi pembelian per tanggal `per`: Operasional vs Buku Besar EATS.
 * @returns keadaan 'belum_aktif' | 'cek_gagal' | 'siap'
 */
export async function posisiPembelian({ per, hariIni = hariIniJakarta() }) {
  const { rows } = await pool.query("select to_char(mulai_periode, 'YYYY-MM-DD') as mulai from perusahaan");
  const mulai = rows[0].mulai;
  const pemetaan = await muatPemetaan();
  const dasar = { mulai, per, hari_ini: hariIni };
  if (!pembelianSiap(pemetaan)) {
    return { ...dasar, keadaan: "belum_aktif", pesan: "Jurnal otomatis pembelian belum aktif: pembaruan database (migrasi 009) belum dipasang. Laporkan ke Lutfi." };
  }

  // Data dari 366 hari sebelum `per` (atau sebelum buku dimulai) sampai hari ini: koreksi invoice sesudah `per`
  // ikut terbaca, dan Tambah Stok lama yang belum ditagih juga.
  const dari = geserHari(per < mulai ? per : mulai, -366);
  const [{ data, cekGagal }, hutang] = await Promise.all([
    ambilKejadianRentang(dari, hariIni),
    ambilOperasional("hutang", { query: { per_tanggal: per }, cadangan: false, periksa: (d) => bacaHutang(d) }),
  ]);
  const gagal = [...new Set([...cekGagal, ...hutang.cekGagal])];
  if (gagal.length) return { ...dasar, keadaan: "cek_gagal", diperbarui: data.generated_at, cek_gagal: gagal };

  const posisi = posisiOperasional(bacaPembelian(data), bacaHutang(hutang.data), { per });
  const akun = Object.fromEntries(KUNCI_SALDO.map((k) => [k, pemetaan.akun[k]]));
  const mutasi = await mutasiPerDokumen(Object.values(akun), per);
  const hasil = bandingkanPosisi(posisi, mutasi, { mulai, akun });
  const namaAkun = (k) => {
    const a = pemetaan.akunInfo.get(akun[k]);
    return a ? `${a.kode} ${a.nama}` : null;
  };
  return {
    ...dasar,
    keadaan: "siap",
    diperbarui: data.generated_at,
    cek_gagal: [],
    ringkas: hasil.ringkas,
    beda: hasil.beda,
    peringatan: posisi.peringatan,
    saldo: Object.fromEntries(Object.entries(hasil.saldo).map(([k, v]) => [k, { akun: namaAkun(k === "belum_ditagih" ? "hutang_belum_ditagih" : k), ...v }])),
    rincian: {
      utang: { total: jumlahPosisi(posisi.utang), baris: daftarPosisi(posisi.utang) },
      belum_ditagih: { total: jumlahPosisi(posisi.belum), baris: daftarPosisi(posisi.belum) },
      opname: posisi.persediaan?.opname ?? null,
    },
  };
}

/** Cek Pembelian: `per` dari query (bawaan hari ini), antara sehari sebelum buku dimulai dan hari ini. */
export async function cekPembelianBuku({ per = null, hariIni = hariIniJakarta() } = {}) {
  const { rows } = await pool.query("select to_char(mulai_periode, 'YYYY-MM-DD') as mulai from perusahaan");
  const mulai = rows[0].mulai;
  const awal = geserHari(mulai, -1);
  const tanggal = per ?? hariIni;
  if (!tanggalSah(tanggal)) throw galat.permintaan("Tanggal tidak sah.");
  if (tanggal > hariIni) throw galat.permintaan("Tanggal tidak boleh setelah hari ini.");
  if (tanggal < awal) {
    return {
      mulai,
      per: tanggal,
      hari_ini: hariIni,
      keadaan: "belum_mulai",
      pesan: `Buku EATS dimulai ${tanggalPanjang(mulai)}. Sebelum itu, lihat hitungan pembelian November–Desember 2026 di Penjualan › Jurnal Otomatis › Pratinjau, dan angka saldo awal di Pembelian › Saldo Awal Pembelian.`,
    };
  }
  return posisiPembelian({ per: tanggal, hariIni });
}

/**
 * Saldo Awal Pembelian per sehari sebelum buku dimulai. Sebelum tanggal itu tiba, angkanya sementara
 * (posisi hari ini) dan ditandai `sementara`.
 */
export async function saldoAwalPembelian({ hariIni = hariIniJakarta() } = {}) {
  const { rows } = await pool.query("select to_char(mulai_periode, 'YYYY-MM-DD') as mulai from perusahaan");
  const tanggalSaldo = geserHari(rows[0].mulai, -1);
  const sementara = hariIni < tanggalSaldo;
  const hasil = await posisiPembelian({ per: sementara ? hariIni : tanggalSaldo, hariIni });
  return { ...hasil, tanggal_saldo_awal: tanggalSaldo, sementara };
}
