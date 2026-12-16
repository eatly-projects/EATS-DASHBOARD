// Ikon, warna, dan keterangan menu untuk sidebar dan kepala halaman (react-icons/fi).
// Ikon milik Accurate sengaja tidak ditiru; yang diambil hanya pola warnanya.
import {
  FiActivity,
  FiArrowDownCircle,
  FiArrowUpCircle,
  FiCreditCard,
  FiDollarSign,
  FiRepeat,
  FiBarChart2,
  FiBookOpen,
  FiBriefcase,
  FiCalendar,
  FiCheckSquare,
  FiClock,
  FiEdit3,
  FiFile,
  FiFileText,
  FiFlag,
  FiGitMerge,
  FiHash,
  FiInbox,
  FiLayers,
  FiPackage,
  FiShoppingCart,
  FiTruck,
  FiList,
  FiPieChart,
  FiRefreshCw,
  FiSettings,
  FiShoppingBag,
  FiShield,
  FiSliders,
  FiThumbsUp,
  FiTrendingDown,
  FiUploadCloud,
  FiUsers,
} from "react-icons/fi";

/** Ikon modul: dipakai judul kelompok di matriks Akses Grup. */
export const IKON_MODUL = { pengaturan: FiSettings, perusahaan: FiBriefcase, buku_besar: FiBookOpen, kas_bank: FiCreditCard, penjualan: FiShoppingBag, pembelian: FiShoppingCart, laporan: FiPieChart };

export const ikonModul = (kode) => IKON_MODUL[kode] ?? FiFile;

export const IKON_MENU = {
  preferensi: FiSliders,
  akses_grup: FiShield,
  pengguna: FiUsers,
  penomoran: FiHash,
  penyetuju_transaksi: FiCheckSquare,
  pemetaan_operasional: FiGitMerge,
  departemen: FiLayers,
  persetujuan: FiThumbsUp,
  log_aktivitas: FiActivity,
  akun_perkiraan: FiList,
  jurnal_umum: FiEdit3,
  pencatatan_beban: FiFileText,
  histori_akun: FiClock,
  penerimaan: FiArrowDownCircle,
  pembayaran: FiArrowUpCircle,
  transfer_bank: FiRepeat,
  histori_bank: FiClock,
  penerimaan_penjualan: FiDollarSign,
  umur_piutang: FiCalendar,
  jurnal_otomatis: FiRefreshCw,
  faktur_pembelian: FiFileText,
  umur_hutang: FiCalendar,
  penerimaan_barang: FiTruck,
  belum_ditagih: FiInbox,
  pembayaran_retur_pembelian: FiPackage,
  cek_pembelian: FiCheckSquare,
  saldo_awal_pembelian: FiFlag,
  hpp_bulanan: FiTrendingDown,
  ringkasan_laba_rugi: FiBarChart2,
  laporan_keuangan: FiPieChart,
  unggah_laporan: FiUploadCloud,
};

export const ikonMenu = (kode) => IKON_MENU[kode] ?? FiFile;

/** Satu kalimat di bawah judul halaman: menjelaskan isi menu dengan bahasa awam. */
export const KETERANGAN_MENU = {
  ringkasan_laba_rugi: "Pendapatan, biaya, dan laba PT EATS per bulan",
  unggah_laporan: "Kirim berkas laporan, AI membacanya, lalu Anda cek dan setujui",
  log_aktivitas: "Siapa mengubah apa dan kapan, beserta isi sebelum dan sesudahnya",
  preferensi: "Data perusahaan, awal periode akuntansi, dan kunci transaksi",
  akses_grup: "Menu apa saja yang boleh dibuka dan diubah setiap kelompok Operator",
  pengguna: "Akun yang boleh masuk, levelnya, dan akses grupnya",
  penomoran: "Susunan nomor otomatis untuk setiap jenis transaksi",
  penyetuju_transaksi: "Transaksi mana yang harus disetujui dulu sebelum masuk pembukuan, dan siapa penyetujunya",
  pemetaan_operasional: "Akun, lini bisnis, dan rekening yang dipakai jurnal otomatis dari aplikasi Operasional",
  departemen: "Lini bisnis untuk memisahkan laba rugi: Maklon, Retail, HORECA, dan Modern Trade",
  persetujuan: "Transaksi yang menunggu disetujui atau ditolak",
  akun_perkiraan: "Daftar akun pembukuan beserta saldonya; saldo awal diisi di sini",
  jurnal_umum: "Catat transaksi apa pun dengan debit dan kredit yang seimbang",
  pencatatan_beban: "Catat beban yang belum dibayar sebagai utang beban; dibayar nanti lewat Kas & Bank",
  histori_akun: "Semua transaksi satu akun dalam rentang tanggal, beserta saldo berjalannya",
  penerimaan: "Catat uang masuk ke rekening atau kas, misalnya setoran modal atau pendapatan lain",
  pembayaran: "Catat uang keluar dari rekening atau kas, misalnya bayar listrik, gaji, atau melunasi utang beban",
  transfer_bank: "Pindahkan uang antar-rekening, misalnya mengisi kas kecil dari BCA",
  histori_bank: "Semua uang masuk dan keluar satu rekening, beserta saldo berjalannya",
  penerimaan_penjualan: "Semua invoice klien dari aplikasi Operasional: yang sudah dibayar dan yang masih belum dibayar",
  umur_piutang: "Piutang klien dari aplikasi Operasional per pelanggan, dikelompokkan menurut lama telatnya",
  jurnal_otomatis: "Penjualan, retur, dan pembayaran dari aplikasi Operasional yang dibukukan otomatis",
  faktur_pembelian: "Invoice supplier dari aplikasi Operasional, angkanya sama dengan halaman Tagihan Supplier",
  umur_hutang: "Hutang ke supplier per supplier, dikelompokkan menurut lama telatnya",
  penerimaan_barang: "Barang yang diterima dari supplier (Tambah Stok di Operasional) dan cara bayarnya",
  belum_ditagih: "Barang sudah diterima tapi invoice supplier-nya belum datang",
  pembayaran_retur_pembelian: "Pembayaran ke supplier, retur pembelian, uang kembali dari supplier, dan koreksi invoice",
  hpp_bulanan: "HPP setiap bulan dari stok opname akhir bulan: persediaan awal + pembelian − retur − persediaan akhir",
  saldo_awal_pembelian: "Angka saldo awal hutang supplier dan persediaan per 31 Desember 2026, beserta rinciannya",
  cek_pembelian: "Apakah hutang supplier di Buku Besar EATS sama dengan aplikasi Operasional",
  laporan_keuangan: "Neraca, Laba Rugi, Neraca Percobaan, Buku Besar, dan Jurnal; bisa diunduh Excel atau dicetak",
};

/**
 * Kotak ikon kecil berwarna menurut jenis menu, mengikuti pola Accurate:
 * biru data induk, hijau transaksi, oranye pengaturan, ungu laporan.
 * Kelas ditulis utuh supaya terbaca Tailwind.
 */
export const KOTAK_JENIS = {
  data_induk: "bg-[hsl(var(--jenis-data-induk))] text-[hsl(var(--jenis-data-induk-isi))]",
  transaksi: "bg-[hsl(var(--jenis-transaksi))] text-[hsl(var(--jenis-transaksi-isi))]",
  pengaturan: "bg-[hsl(var(--jenis-pengaturan))] text-[hsl(var(--jenis-pengaturan-isi))]",
  laporan: "bg-[hsl(var(--jenis-laporan))] text-[hsl(var(--jenis-laporan-isi))]",
};

// Modul ini selalu paling bawah, berurutan. Modul lain (transaksi, data induk di
// tahap berikutnya) tampil di atasnya, mengikuti urutan dari server.
const MODUL_BAWAH = ["laporan", "perusahaan", "pengaturan"];

/** Modul diurutkan untuk sidebar: pekerjaan harian di atas, Pengaturan paling bawah. */
export function urutkanModul(modul) {
  const peringkat = (m) => MODUL_BAWAH.indexOf(m.kode);
  return [...modul].sort((a, b) => peringkat(a) - peringkat(b));
}
