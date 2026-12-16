// Menu Pembelian (rancangan "Pembelian di EATS", 15 Des 2026). Semua baca-saja dari aplikasi Operasional:
// isian pembelian (Tambah Stok, invoice supplier, bayar, retur) tetap di Operasional.
//   GET /faktur, /umur-hutang          ← /hutang Operasional (sama dengan halaman Tagihan Supplier)
//   GET /penerimaan-barang?dari&sampai ← /kejadian
//   GET /belum-ditagih                 ← /kejadian 366 hari terakhir
//   GET /pembayaran-retur?dari&sampai  ← /kejadian
// Kalau ada cek Operasional yang gagal, angkanya tidak dikirim (sama dengan Umur Piutang).
import { Router } from "express";
import { kirim } from "../../shared/http.js";
import { wajibMasuk } from "../../shared/middleware/auth.js";
import { wajibHak } from "../../shared/akses/hak.js";
import { bacaRentang as bacaRentangMurni, geserHari } from "./pembelian.rentang.js";
import { hariIni as hariIniJakarta } from "../penomoran/penomoran.service.js";
import { ambilOperasional } from "../operasional/operasional.klien.js";
import { ambilKejadianRentang } from "../jurnal-otomatis/sinkron.service.js";
import { bacaHutang, bacaPembelian } from "./pembelian.baca.js";
import { susunBelumDitagih, susunHutangLayar, susunPembayaranRetur, susunPenerimaanLayar } from "./pembelian.layar.js";
import { cekPembelianBuku, saldoAwalPembelian } from "./pembelian.cek.service.js";
import { hppBulanan } from "./pembelian.hpp.service.js";

export const pembelianRouter = Router();
pembelianRouter.use(wajibMasuk);

const bacaRentang = (q) => bacaRentangMurni(q, hariIniJakarta());

async function hutangLayar(_req, res) {
  const { data, basi, cekGagal } = await ambilOperasional("hutang", { periksa: (d) => bacaHutang(d) });
  if (cekGagal.length) return kirim(res, { diperbarui: data.generated_at, basi, cek_gagal: cekGagal, faktur: [], per_supplier: [], total: null });
  kirim(res, { ...susunHutangLayar(bacaHutang(data)), basi, cek_gagal: [] });
}
pembelianRouter.get("/faktur", wajibHak("faktur_pembelian", "lihat"), hutangLayar);
pembelianRouter.get("/umur-hutang", wajibHak("umur_hutang", "lihat"), hutangLayar);

/** Kejadian pembelian [dari, sampai] dari Operasional (tanpa cadangan: rentangnya berbeda-beda). */
async function kejadian(dari, sampai) {
  const { data, cekGagal } = await ambilKejadianRentang(dari, sampai);
  return { data, cekGagal, p: cekGagal.length ? null : bacaPembelian(data) };
}

pembelianRouter.get("/penerimaan-barang", wajibHak("penerimaan_barang", "lihat"), async (req, res) => {
  const r = bacaRentang(req.query);
  const { data, cekGagal, p } = await kejadian(r.dari, r.sampai);
  if (!p) return kirim(res, { diperbarui: data.generated_at, ...r, cek_gagal: cekGagal, baris: [], total: null });
  kirim(res, { diperbarui: data.generated_at, cek_gagal: [], ...susunPenerimaanLayar(p, r) });
});

pembelianRouter.get("/belum-ditagih", wajibHak("belum_ditagih", "lihat"), async (_req, res) => {
  const hariIni = hariIniJakarta();
  const { data, cekGagal, p } = await kejadian(geserHari(hariIni, -365), hariIni);
  if (!p) return kirim(res, { diperbarui: data.generated_at, hari_ini: hariIni, cek_gagal: cekGagal, baris: [], per_supplier: [], total: null });
  kirim(res, { diperbarui: data.generated_at, cek_gagal: [], ...susunBelumDitagih(p, { hariIni }) });
});

pembelianRouter.get("/cek", wajibHak("cek_pembelian", "lihat"), async (req, res) =>
  kirim(res, await cekPembelianBuku({ per: req.query.per ? String(req.query.per) : null })),
);

pembelianRouter.get("/saldo-awal", wajibHak("saldo_awal_pembelian", "lihat"), async (_req, res) => kirim(res, await saldoAwalPembelian()));

pembelianRouter.get("/hpp", wajibHak("hpp_bulanan", "lihat"), async (_req, res) => kirim(res, await hppBulanan()));

pembelianRouter.get("/pembayaran-retur", wajibHak("pembayaran_retur_pembelian", "lihat"), async (req, res) => {
  const r = bacaRentang(req.query);
  const { data, cekGagal, p } = await kejadian(r.dari, r.sampai);
  if (!p) return kirim(res, { diperbarui: data.generated_at, ...r, cek_gagal: cekGagal, pembayaran: [], retur: [], pengembalian: [], koreksi: [], total: null });
  kirim(res, { diperbarui: data.generated_at, cek_gagal: [], ...susunPembayaranRetur(p, r) });
});
