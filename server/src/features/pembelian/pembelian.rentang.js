// Rentang tanggal untuk layar Pembelian. Fungsi murni (tanpa database) agar bisa dites tanpa .env.
import { galat } from "../../shared/http.js";
import { tanggalSah } from "../../shared/tanggal.js";

const HARI = 24 * 60 * 60 * 1000;
export const geserHari = (t, n) => new Date(Date.parse(`${t}T00:00:00Z`) + n * HARI).toISOString().slice(0, 10);

/** Rentang dari query; bawaan = awal bulan ini sampai hari ini. Paling panjang 366 hari. */
export function bacaRentang(q, hariIni) {
  const dari = q.dari ? String(q.dari) : `${hariIni.slice(0, 7)}-01`;
  const sampai = q.sampai ? String(q.sampai) : hariIni;
  if (!tanggalSah(dari) || !tanggalSah(sampai)) throw galat.permintaan("Tanggal tidak sah.");
  if (dari > sampai) throw galat.permintaan("Tanggal awal tidak boleh setelah tanggal akhir.");
  if (geserHari(dari, 365) < sampai) throw galat.permintaan("Rentang paling panjang satu tahun (366 hari).");
  return { dari, sampai };
}
