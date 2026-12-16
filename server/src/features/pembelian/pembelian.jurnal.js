// Satu pintu jurnal pembelian untuk sinkron dan pratinjau (fungsi murni). Dipanggil dari hitungJurnal
// (jurnal-otomatis/sinkron.service.js) sesudah jurnal penjualan.
//
// Pengaman: selama migrasi 009 belum dipasang (kunci pemetaan pembelian belum ada di database), jurnal
// pembelian TIDAK disusun sama sekali, supaya sinkron penjualan tetap berjalan seperti sebelumnya. Yang
// muncul hanya satu peringatan.
import { buatPemakai, KUNCI_PEMBELIAN } from "../jurnal-otomatis/susun.js";
import { bacaPembelian } from "./pembelian.baca.js";
import { cekPembelian, susunJurnalPembelian } from "./pembelian.susun.js";
import { susunHppBulanan } from "./pembelian.hpp.js";

export const DAFTAR_PEMBELIAN = [
  "penerimaan_barang",
  "invoice_supplier",
  "koreksi_invoice_supplier",
  "pembayaran_supplier",
  "retur_pembelian",
  "pengembalian_supplier",
  "nilai_persediaan",
];

/** Ada data pembelian di jawaban Operasional? (Operasional lama tidak mengirim daftar pembelian.) */
export const adaPembelian = (data) => DAFTAR_PEMBELIAN.some((k) => Array.isArray(data?.[k]) && data[k].length > 0);

/** Siap = semua kunci pemetaan pembelian sudah ada (migrasi 009 terpasang). */
export const pembelianSiap = (pemetaan) => KUNCI_PEMBELIAN.every((k) => pemetaan.adaKunci?.has(k));

/**
 * @returns {{ p, jurnal, masalah: string[], peringatan: object[], cek: object|null, aktif: boolean }}
 */
export function hitungPembelian(data, { mulaiBuku, pemetaan }) {
  if (!adaPembelian(data)) return { p: null, jurnal: [], masalah: [], peringatan: [], cek: null, aktif: false };
  const p = bacaPembelian(data);
  if (!pembelianSiap(pemetaan)) {
    return {
      p,
      jurnal: [],
      masalah: [],
      peringatan: [
        {
          jenis: "pembelian_belum_aktif",
          nomor: "Pembelian",
          url_operasional: null,
          pesan: "Jurnal otomatis pembelian belum aktif: pembaruan database (migrasi 009) belum dipasang. Laporkan ke Lutfi.",
        },
      ],
      cek: null,
      aktif: false,
    };
  }
  const masalah = new Set();
  const pemakai = buatPemakai(pemetaan, masalah);
  const hasil = susunJurnalPembelian(p, { mulaiBuku, pemakai });
  const cek = cekPembelian(hasil.jurnal, p, { mulaiBuku, akunUtang: pemetaan.akun.utang_usaha, akunBelumDitagih: pemetaan.akun.hutang_belum_ditagih });
  // Tahap G: HPP bulanan dari stok opname (hanya kalau Operasional mengirim nilai persediaan).
  const hpp = Array.isArray(data.nilai_persediaan) ? susunHppBulanan(p, { mulaiBuku, akun: pemakai.akun }) : { jurnal: [], peringatan: [], rincian: [] };
  return {
    p,
    jurnal: [...hasil.jurnal, ...hpp.jurnal],
    masalah: [...masalah],
    peringatan: [...hasil.peringatan, ...cek.peringatan, ...hpp.peringatan],
    cek: cek.ringkas,
    hpp: hpp.rincian,
    aktif: true,
  };
}
