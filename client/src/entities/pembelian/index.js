// Menu Pembelian (baca-saja): data pembelian dibaca dari aplikasi Operasional lewat backend EATS.
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { apiGet } from "@/shared/api/client";

export const NAMA_JENIS_BARANG = { bahan_baku: "Bahan baku", packaging: "Packaging", cleaning: "Kebersihan", barang_jadi: "Barang jadi" };

export const NAMA_STATUS_BAYAR = {
  ditagih: "Sudah ada invoice",
  tunai: "Dibayar tunai",
  belum_ditagih: "Ditagih nanti",
  lama: "Cara bayar belum dipilih",
};

export const NAMA_STATUS_HUTANG = {
  belum: "Belum dibayar",
  sebagian: "Dibayar sebagian",
  lunas: "Lunas",
  harus_dikembalikan: "Supplier harus mengembalikan uang",
};

function usePembelian(kunci, jalur, params) {
  return useQuery({
    queryKey: ["pembelian", kunci, params ?? null],
    queryFn: () => apiGet(jalur, params),
    placeholderData: keepPreviousData,
  });
}

/** Faktur Pembelian dan Umur Hutang memakai data yang sama (/hutang Operasional). */
export const useFakturPembelian = () => usePembelian("faktur", "/pembelian/faktur");
export const useUmurHutang = () => usePembelian("umur-hutang", "/pembelian/umur-hutang");
export const usePenerimaanBarang = (rentang) => usePembelian("penerimaan-barang", "/pembelian/penerimaan-barang", rentang);
export const useBelumDitagih = () => usePembelian("belum-ditagih", "/pembelian/belum-ditagih");
export const useCekPembelian = (per) => usePembelian("cek", "/pembelian/cek", per ? { per } : undefined);
export const useHppBulanan = () => usePembelian("hpp", "/pembelian/hpp");
export const useSaldoAwalPembelian = () => usePembelian("saldo-awal", "/pembelian/saldo-awal");
export const usePembayaranRetur = (rentang) => usePembelian("pembayaran-retur", "/pembelian/pembayaran-retur", rentang);
