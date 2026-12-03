// Penjualan › Penerimaan Penjualan (baca-saja). Data diambil langsung dari aplikasi Operasional setiap kali
// dibuka; kalau Operasional tidak bisa dihubungi, yang tampil data terakhir (basi = true). Kalau ada cek
// Operasional yang gagal, angkanya tidak dikirim (sama dengan Umur Piutang).
import { Router } from "express";
import { kirim } from "../../shared/http.js";
import { wajibMasuk } from "../../shared/middleware/auth.js";
import { wajibHak } from "../../shared/akses/hak.js";
import { ambilOperasional } from "../operasional/operasional.klien.js";
import { susunPenerimaan } from "./penerimaan-penjualan.service.js";

export const penerimaanPenjualanRouter = Router();
penerimaanPenjualanRouter.use(wajibMasuk);

penerimaanPenjualanRouter.get("/", wajibHak("penerimaan_penjualan", "lihat"), async (_req, res) => {
  const { data, basi, cekGagal } = await ambilOperasional("piutang", { periksa: (d) => susunPenerimaan(d) });
  if (cekGagal.length) {
    return kirim(res, { diperbarui: data.generated_at, hari_ini: data.hari_ini_jakarta ?? null, basi, cek_gagal: cekGagal, baris: [], total: null });
  }
  kirim(res, { ...susunPenerimaan(data), basi, cek_gagal: [] });
});
