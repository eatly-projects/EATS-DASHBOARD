# Penerimaan Penjualan + sembunyikan menu lain — rencana

**Asal permintaan:** Lutfi dan Finance, 3 Des 2026, diteruskan sesi Operasional (boomboo-operations-72).
Keputusan Lutfi (3 Des): Pengaturan tetap tampil khusus Administrator; invoice tanpa CO ikut tampil
(datanya menyusul di §105); Outstanding = `sisa_rp`; kolom "≤7 / ≥7 Hari" DITUNDA; satu invoice boleh
mencakup beberapa PO (dibangun Operasional di §105). Rilis menunggu kata "boleh" langsung dari Lutfi.

**Branch:** `penerimaan-penjualan` dari `main` (worktree `.worktrees/penerimaan-penjualan`), terpisah dari
langkah 4 (jurnal otomatis) yang belum di-commit. Tanpa migrasi database.

## Bagian 1 — Sembunyikan menu (bukan hapus)

- `server/src/shared/akses/menu.js`: `MENU_TERSEMBUNYI` (Set kode menu). Isinya semua menu kecuali modul
  Pengaturan dan `penerimaan_penjualan`. Memunculkan lagi = hapus kodenya dari daftar.
- `susunNavigasi` membuang menu tersembunyi, dan mengirim `beranda` = alamat halaman pertama:
  Ringkasan (`/`) kalau tampil, kalau tidak Penerimaan Penjualan, kalau tidak menu pertama, atau `null`.
- `menuMatriks` (Akses Grup) tidak memuat menu tersembunyi. `rapikanHak` menolak kode tersembunyi.
  Simpan akses grup **tidak menghapus** hak menu tersembunyi yang sudah ada (data tetap utuh).
- API menu tersembunyi tetap jalan sesuai hak (hanya tidak tampil di aplikasi).
- Client: tab Dashboard hanya tampil kalau Ringkasan ada di navigasi; alamat `/` dialihkan ke `beranda`.

Tes (`test/menu-tersembunyi.test.js`): navigasi Administrator = Pengaturan + Penjualan › Penerimaan
Penjualan saja, `beranda` = `/penjualan/penerimaan-penjualan`; menuMatriks tanpa menu tersembunyi;
simpan akses grup mempertahankan baris hak menu tersembunyi; kirim kode tersembunyi → 400.
Tes lama yang memakai menu yang kini tersembunyi diberi daftar tersembunyi kosong lewat parameter.

## Bagian 2 — Penjualan › Penerimaan Penjualan (baca-saja)

- Menu `penerimaan_penjualan` (laporan, aksi lihat), path `/penjualan/penerimaan-penjualan`.
- `GET /api/penerimaan-penjualan` membaca `/piutang` Operasional lewat `ambilOperasional` (cadangan dan
  cek silang sama dengan Umur Piutang). Semua dokumen, termasuk yang lunas. Urut tanggal invoice terbaru.
- Per baris: nomor invoice, jenis dokumen, nomor PO klien, pelanggan, tanggal invoice, jatuh tempo,
  total, retur, dibayarkan, dikembalikan, outstanding (= `sisa_rp`), harus dikembalikan, status, tautan.
  Total di bawah = jumlah baris (sen, BigInt).
- Data §105 (nomor/tanggal invoice CO, jatuh tempo CO, invoice kertas dikirim, rincian pembayaran +
  rekening, tautan terkait, invoice tanpa CO) **belum ada**: kolomnya tampil "—" dan disambungkan setelah
  nama field persis dikirim Operasional.
- Layar: kartu ringkasan, saringan Pelanggan / Status / Bulan invoice, tabel di layar lebar dan kartu
  di HP/tablet, tombol "Buka di Operasional" per baris. Tanpa singkatan.

Tes (`test/penerimaan-penjualan.test.js`): susunan dari `contohPiutang` (lunas ikut, urutan, total, nilai
"—" untuk data §105 = `null`), cek gagal → baris kosong + `cek_gagal`, tanpa hak → 403.

## Selesai bila

`npm run uji` hijau, `npm run build` client lulus, dicek di browser lokal (desktop, 820 px, 390 px),
PROGRESS.md diperbarui. Commit/push hanya dengan izin Lutfi langsung.
