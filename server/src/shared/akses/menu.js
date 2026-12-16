// Satu-satunya daftar menu aplikasi. Dipakai untuk:
//   - hak akses per menu yang diperiksa server (hak.js)
//   - isi navigasi yang dikirim ke browser (GET /api/navigasi)
//   - isi matriks di Pengaturan > Akses Grup
// Urutan modul = urutan ikon di bilah kiri. Modul yang belum dibangun belum
// dicantumkan. Tahap berikutnya menambah modul dan menu di sini.
//
// jenis menentukan warna kotak menu, mengikuti Accurate:
//   data_induk biru · transaksi hijau · pengaturan oranye · laporan ungu
export const JENIS = ["data_induk", "transaksi", "pengaturan", "laporan"];

export const SEMUA_AKSI = ["lihat", "buat", "ubah", "hapus"];

/** Menu laporan baca-saja (hanya hak Lihat). */
const menuBaca = (kode, nama, path, keterangan) => ({ kode, nama, jenis: "laporan", path, aksi: ["lihat"], keteranganAksi: { lihat: keterangan } });

export const MODUL = [
  {
    kode: "pengaturan",
    nama: "Pengaturan",
    khususAdministrator: true,
    menu: [
      { kode: "preferensi", nama: "Preferensi", jenis: "pengaturan", path: "/pengaturan/preferensi" },
      { kode: "akses_grup", nama: "Akses Grup", jenis: "pengaturan", path: "/pengaturan/akses-grup" },
      { kode: "pengguna", nama: "Pengguna", jenis: "pengaturan", path: "/pengaturan/pengguna" },
      { kode: "penomoran", nama: "Penomoran", jenis: "pengaturan", path: "/pengaturan/penomoran" },
      { kode: "penyetuju_transaksi", nama: "Penyetuju Transaksi", jenis: "pengaturan", path: "/pengaturan/penyetuju-transaksi" },
      // Akun, lini bisnis, dan rekening untuk jurnal otomatis dari aplikasi Operasional (spec §5.3).
      { kode: "pemetaan_operasional", nama: "Pemetaan Operasional", jenis: "pengaturan", path: "/pengaturan/pemetaan-operasional" },
    ],
  },
  {
    kode: "perusahaan",
    nama: "Perusahaan",
    menu: [
      { kode: "departemen", nama: "Departemen", jenis: "data_induk", path: "/perusahaan/departemen" },
      {
        kode: "persetujuan",
        nama: "Persetujuan",
        jenis: "laporan",
        path: "/perusahaan/persetujuan",
        aksi: ["lihat"],
        keteranganAksi: { lihat: "Melihat transaksi yang menunggu persetujuan. Yang bisa menyetujui hanya penyetuju di Pengaturan" },
      },
      { kode: "log_aktivitas", nama: "Log Aktivitas", jenis: "laporan", path: "/perusahaan/log-aktivitas", aksi: ["lihat"] },
    ],
  },
  {
    kode: "buku_besar",
    nama: "Buku Besar",
    menu: [
      { kode: "akun_perkiraan", nama: "Akun Perkiraan", jenis: "data_induk", path: "/buku-besar/akun" },
      { kode: "jurnal_umum", nama: "Jurnal Umum", jenis: "transaksi", path: "/buku-besar/jurnal-umum" },
      { kode: "pencatatan_beban", nama: "Pencatatan Beban", jenis: "transaksi", path: "/buku-besar/pencatatan-beban" },
      { kode: "histori_akun", nama: "Histori Akun", jenis: "laporan", path: "/buku-besar/histori-akun", aksi: ["lihat"] },
    ],
  },
  {
    kode: "kas_bank",
    nama: "Kas & Bank",
    menu: [
      { kode: "penerimaan", nama: "Penerimaan", jenis: "transaksi", path: "/kas-bank/penerimaan" },
      { kode: "pembayaran", nama: "Pembayaran", jenis: "transaksi", path: "/kas-bank/pembayaran" },
      { kode: "transfer_bank", nama: "Transfer Bank", jenis: "transaksi", path: "/kas-bank/transfer-bank" },
      { kode: "histori_bank", nama: "Histori Bank", jenis: "laporan", path: "/kas-bank/histori-bank", aksi: ["lihat"] },
    ],
  },
  {
    // Penjualan diinput di aplikasi Operasional; EATS hanya membaca (spec §5).
    kode: "penjualan",
    nama: "Penjualan",
    menu: [
      {
        kode: "penerimaan_penjualan",
        nama: "Penerimaan Penjualan",
        jenis: "laporan",
        path: "/penjualan/penerimaan-penjualan",
        aksi: ["lihat"],
        keteranganAksi: { lihat: "Melihat invoice klien dan pembayarannya dari aplikasi Operasional" },
      },
      {
        kode: "umur_piutang",
        nama: "Umur Piutang",
        jenis: "laporan",
        path: "/penjualan/umur-piutang",
        aksi: ["lihat"],
        keteranganAksi: { lihat: "Melihat piutang klien dari aplikasi Operasional" },
      },
      {
        kode: "jurnal_otomatis",
        nama: "Jurnal Otomatis",
        jenis: "transaksi",
        path: "/penjualan/jurnal-otomatis",
        aksi: ["lihat", "ubah"],
        keteranganAksi: {
          lihat: "Melihat jurnal otomatis, pemberitahuan, dan pratinjau dari aplikasi Operasional",
          ubah: "Menjalankan sinkron dan menandai pemberitahuan sudah dibaca",
        },
      },
    ],
  },
  {
    // Pembelian diinput di aplikasi Operasional; EATS hanya membaca dan membukukan (rancangan "Pembelian di
    // EATS", disetujui Lutfi 15 Des 2026). Menu baru ini boleh tampil (perintah Lutfi 16 Des 2026).
    kode: "pembelian",
    nama: "Pembelian",
    menu: [
      menuBaca("faktur_pembelian", "Faktur Pembelian", "/pembelian/faktur", "Melihat invoice supplier dan sisa hutangnya dari aplikasi Operasional"),
      menuBaca("umur_hutang", "Umur Hutang", "/pembelian/umur-hutang", "Melihat hutang ke supplier per supplier, menurut lama telatnya"),
      menuBaca("penerimaan_barang", "Penerimaan Barang", "/pembelian/penerimaan-barang", "Melihat barang yang diterima dari supplier (Tambah Stok)"),
      menuBaca("belum_ditagih", "Barang Diterima Belum Ditagih", "/pembelian/belum-ditagih", "Melihat barang yang sudah diterima tetapi invoice supplier-nya belum ada"),
      menuBaca(
        "pembayaran_retur_pembelian",
        "Pembayaran & Retur Pembelian",
        "/pembelian/pembayaran-retur",
        "Melihat pembayaran ke supplier, retur pembelian, uang kembali dari supplier, dan koreksi invoice",
      ),
      menuBaca("cek_pembelian", "Cek Pembelian", "/pembelian/cek", "Melihat kecocokan hutang supplier di Buku Besar EATS dengan aplikasi Operasional"),
      menuBaca(
        "saldo_awal_pembelian",
        "Saldo Awal Pembelian",
        "/pembelian/saldo-awal",
        "Melihat angka saldo awal hutang supplier dan persediaan per 31 Desember 2026 dari aplikasi Operasional",
      ),
      menuBaca("hpp_bulanan", "HPP Bulanan", "/pembelian/hpp", "Melihat hitungan HPP setiap bulan dari stok opname akhir bulan"),
    ],
  },
  {
    kode: "laporan",
    nama: "Laporan",
    menu: [
      { kode: "ringkasan_laba_rugi", nama: "Ringkasan Laba Rugi", jenis: "laporan", path: "/", aksi: ["lihat"] },
      { kode: "laporan_keuangan", nama: "Laporan Keuangan", jenis: "laporan", path: "/laporan/keuangan", aksi: ["lihat"] },
      {
        kode: "unggah_laporan",
        nama: "Unggah Laporan",
        jenis: "transaksi",
        path: "/laporan/unggah",
        aksi: ["lihat", "buat", "ubah", "hapus"],
        keteranganAksi: {
          buat: "Mengunggah berkas dan meminta AI membacanya",
          ubah: "Menyetujui hasil bacaan AI",
          hapus: "Membatalkan unggahan",
        },
      },
    ],
  },
];

/**
 * Menu yang disembunyikan sementara (permintaan Lutfi dan Finance, 3 Desember 2026: fitur dibahas satu per
 * satu). Menu ini tidak tampil di aplikasi dan di matriks Akses Grup, tetapi kode, data, dan hak aksesnya
 * tetap ada. Untuk memunculkan lagi sebuah menu, hapus kodenya dari daftar ini.
 * Yang tetap tampil: modul Pengaturan (khusus Administrator, termasuk Pemetaan Operasional),
 * Penjualan › Penerimaan Penjualan, dan Penjualan › Jurnal Otomatis (tahap 4: pratinjau November–Desember 2026
 * untuk uji coba Desember, sinkron mulai 1 Januari 2027). Untuk menyembunyikan Jurnal Otomatis juga, tambahkan
 * "jurnal_otomatis" ke daftar ini. Modul Pembelian (16 Des 2026) juga tampil seluruhnya.
 */
export const MENU_TERSEMBUNYI = new Set([
  "departemen",
  "persetujuan",
  "log_aktivitas",
  "akun_perkiraan",
  "jurnal_umum",
  "pencatatan_beban",
  "histori_akun",
  "penerimaan",
  "pembayaran",
  "transfer_bank",
  "histori_bank",
  "umur_piutang",
  "ringkasan_laba_rugi",
  "laporan_keuangan",
  "unggah_laporan",
]);

/** Aksi yang dimiliki sebuah menu. Menu tanpa daftar aksi memakai keempatnya. */
export const aksiMenu = (menu) => menu.aksi ?? SEMUA_AKSI;

const PETA = new Map(MODUL.flatMap((modul) => modul.menu.map((menu) => [menu.kode, { ...menu, modul }])));

export const cariMenu = (kode) => PETA.get(kode);

export const semuaMenu = () => [...PETA.values()];

/**
 * Modul dan menu yang hak aksesnya bisa diatur lewat Akses Grup (bukan khusus Administrator, tidak
 * tersembunyi). Modul tanpa menu dibuang.
 */
export function menuMatriks(tersembunyi = MENU_TERSEMBUNYI) {
  return MODUL.filter((m) => !m.khususAdministrator)
    .map((m) => ({
      kode: m.kode,
      nama: m.nama,
      menu: m.menu
        .filter((menu) => !tersembunyi.has(menu.kode))
        .map((menu) => ({ kode: menu.kode, nama: menu.nama, aksi: aksiMenu(menu), keteranganAksi: menu.keteranganAksi ?? {} })),
    }))
    .filter((m) => m.menu.length > 0);
}
