// Jurnal otomatis dari aplikasi Operasional (spec §5.3): pemetaan, sinkron, daftar jurnal, pemberitahuan
// bulan terkunci, dan pratinjau November–Desember 2026.
import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiGet, apiPost, apiPut } from "@/shared/api/client";

export const NAMA_JENIS = {
  tagihan: "Penjualan",
  retur: "Retur",
  pembayaran: "Pembayaran",
  pengembalian: "Pengembalian uang",
  pindah_dokumen: "Pindah uang",
  invoice_tanpa_co: "Penjualan tanpa CO",
  penerimaan_barang: "Barang diterima",
  belanja_tunai: "Belanja tunai",
  invoice_supplier: "Invoice supplier",
  koreksi_invoice_supplier: "Koreksi invoice supplier",
  pembayaran_supplier: "Bayar supplier",
  retur_pembelian: "Retur pembelian",
  pengembalian_supplier: "Uang kembali dari supplier",
  hpp_bulanan: "HPP bulanan",
};

export const NAMA_HASIL = {
  berjalan: "Sedang berjalan",
  berhasil: "Berhasil",
  gagal: "Gagal",
  belum_mulai: "Belum ada yang dibukukan",
};

const KUNCI_PEMETAAN = ["pemetaan-operasional"];

export function usePemetaanOperasional() {
  return useQuery({ queryKey: KUNCI_PEMETAAN, queryFn: () => apiGet("/pemetaan-operasional") });
}

export function useSimpanPemetaan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body) => apiPut("/pemetaan-operasional", body),
    meta: { pesanMemuat: "Menyimpan pemetaan…", pesanBerhasil: "Pemetaan tersimpan." },
    onSuccess: (data) => {
      qc.setQueryData(KUNCI_PEMETAAN, data);
      qc.invalidateQueries({ queryKey: ["jurnal-otomatis"] });
    },
  });
}

export function useStatusSinkron() {
  return useQuery({ queryKey: ["jurnal-otomatis", "status"], queryFn: () => apiGet("/jurnal-otomatis/status") });
}

/** Sinkron yang dijawab "gagal" dijadikan galat supaya toast-nya merah; rinciannya dibaca dari status. */
export function useSinkronkan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const d = await apiPost("/jurnal-otomatis/sinkron");
      if (d.hasil === "gagal") throw new Error(d.pesan);
      return d;
    },
    meta: {
      pesanMemuat: "Menyinkronkan dengan aplikasi Operasional…",
      pesanBerhasil: (d) => (d.hasil === "belum_mulai" ? d.pesan : `Sinkron selesai: ${d.pesan.charAt(0).toLowerCase()}${d.pesan.slice(1)}`),
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ["jurnal-otomatis"] });
      qc.invalidateQueries({ queryKey: ["laporan-keuangan"] });
      qc.invalidateQueries({ queryKey: ["akun"] });
    },
  });
}

/** bulan 'YYYY-MM' atau null untuk semua bulan. */
export function useDaftarJurnalOtomatis(bulan) {
  return useInfiniteQuery({
    queryKey: ["jurnal-otomatis", "daftar", bulan ?? "semua"],
    queryFn: ({ pageParam }) => apiGet("/jurnal-otomatis/jurnal", { ...(bulan ? { bulan } : {}), halaman: pageParam }),
    initialPageParam: 1,
    getNextPageParam: (akhir) => (akhir.halaman * akhir.ukuran < akhir.jumlah ? akhir.halaman + 1 : undefined),
    placeholderData: keepPreviousData,
  });
}

export function useJurnalOtomatis(id) {
  return useQuery({ queryKey: ["jurnal-otomatis", "rincian", id], queryFn: () => apiGet(`/jurnal-otomatis/jurnal/${id}`), enabled: Boolean(id) });
}

/** `aktif` = pengguna punya hak lihat Jurnal Otomatis (lencana sidebar dan pita Dashboard). */
export function usePemberitahuanOperasional(aktif = true) {
  return useQuery({
    queryKey: ["jurnal-otomatis", "pemberitahuan"],
    queryFn: () => apiGet("/jurnal-otomatis/pemberitahuan"),
    enabled: aktif,
    staleTime: 5 * 60_000,
    meta: { diamkanGalat: true },
  });
}

export function useTandaiDibaca() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id) => apiPost(`/jurnal-otomatis/pemberitahuan/${id}/dibaca`),
    meta: { pesanMemuat: "Menandai sudah dibaca…", pesanBerhasil: "Pemberitahuan ditandai sudah dibaca." },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["jurnal-otomatis", "pemberitahuan"] }),
  });
}

/** Pratinjau memanggil Operasional (bisa sampai 20 detik), jadi hanya diambil setelah tombol ditekan. */
export function usePratinjau(aktif) {
  return useQuery({
    queryKey: ["jurnal-otomatis", "pratinjau"],
    queryFn: () => apiGet("/jurnal-otomatis/pratinjau"),
    enabled: aktif,
    staleTime: 5 * 60_000,
  });
}
