// Penjualan › Penerimaan Penjualan: semua invoice klien dari aplikasi Operasional lewat backend EATS.
import { useQuery } from "@tanstack/react-query";
import { apiGet } from "@/shared/api/client";

/** Saringan status. "Lunas" juga memuat invoice yang kelebihan bayar (harus dikembalikan ke klien). */
export const STATUS = [
  { kode: "semua", nama: "Semua status", cocok: () => true },
  { kode: "belum_lunas", nama: "Belum lunas", cocok: (s) => s === "belum" || s === "sebagian" },
  { kode: "lunas", nama: "Lunas", cocok: (s) => s === "lunas" || s === "harus_dikembalikan" },
];

export const NAMA_STATUS = {
  belum: "Belum dibayar",
  sebagian: "Dibayar sebagian",
  lunas: "Lunas",
  harus_dikembalikan: "Kelebihan bayar",
};

export function usePenerimaanPenjualan() {
  return useQuery({ queryKey: ["penerimaan-penjualan"], queryFn: () => apiGet("/penerimaan-penjualan") });
}
