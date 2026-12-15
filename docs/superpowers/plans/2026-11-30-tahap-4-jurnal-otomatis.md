# Tahap 4: Jurnal Otomatis dari Operasional — Rencana Kerja

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Penjualan, retur, pembayaran, dan pengembalian dari aplikasi Operasional dibukukan otomatis ke Buku Besar EATS
(mulai 1 Januari 2027), dengan pratinjau November–Desember 2026 yang tidak disimpan untuk uji coba Desember.

**Architecture:** Backend membaca `GET /api/eaats/kejadian` lewat penghubung yang sudah ada (diperluas dengan parameter
rentang). Fungsi murni `susunJurnalOtomatis` mengubah kejadian menjadi jurnal per kejadian memakai pemetaan akun,
lini bisnis, dan rekening. Sinkron menghitung jurnal setiap bulan, membandingkan sidik (isi kanonik) per bulan dengan yang
tersimpan, lalu menulis ulang utuh hanya bulan yang berbeda dalam satu transaksi database. Bulan terkunci ikut ditulis
ulang, tercatat di Log Aktivitas, dan memunculkan pemberitahuan. Pratinjau memakai fungsi yang sama tanpa menulis jurnal.

**Tech Stack:** Express 5 + pg (schema `finance` / `finance_uji`), zod, node:test; Vite React 18 JS + TanStack Query +
shadcn + react-hot-toast; Vercel Cron.

**Spec:** `docs/superpowers/specs/2026-11-24-kas-bank-dan-sambungan-operasional-design.md` §5.1 dan §5.3 (disetujui
Lutfi 2026-11-24). Kontrak data: `C:\projects\boomboo-operations\docs\INTEGRASI-EAATS.md` bagian 9–10 (kontrak yang
berlaku kalau berbeda).

## Global Constraints

- Rupiah dari Operasional selalu bilangan bulat; di EATS dihitung dalam sen `BigInt` (`keSen`/`dariSen` di `src/shared/uang.js`), tidak pernah float.
- Pasangan jurnal persis tabel spec §5.3; lini bisnis = `segmen`, `null` = "Tanpa lini bisnis".
- Kejadian bertanggal sebelum `perusahaan.mulai_periode` (2027-01-01) tidak pernah disimpan ke Buku Besar. Tagihan dokumen sebelum tanggal itu tidak dijurnal; retur, pembayaran, dan pengembalian sesudahnya tetap dijurnal.
- Hanya pembayaran `status = 'dikonfirmasi'`. Tagihan, retur, pengembalian yang `batal_at` terisi tidak dijurnal. Pembayaran atas dokumen batal tetap dijurnal dan memunculkan peringatan.
- `pindah_dokumen`: satu jurnal per pasangan, Debit Piutang (dokumen asal) dan Kredit Piutang (dokumen tujuan), tanpa baris Kas & Bank.
- Blok `cek` Operasional ada yang gagal → sinkron berhenti, jurnal lama dibiarkan. Jurnal otomatis tidak bisa diubah/dihapus di EATS dan tidak melewati Penyetuju Transaksi.
- Galat sambungan tidak pernah dijawab 401 (browser menganggapnya sesi habis). Kunci tidak pernah dikirim ke browser, log, atau pesan.
- Tulisan wajib di layar jurnal otomatis: "Data ini hanya bisa diubah di aplikasi Operasional" dan tombol "Buka di Operasional".
- Tampilan: tanpa singkatan, angka tidak terpotong, "—" (bukan Rp 0) untuk yang tidak diukur, skeleton saat memuat, toast untuk setiap permintaan, responsif HP 390 px / tablet 820 px / desktop.
- Tes hanya di `finance_uji` dan tidak pernah memanggil Operasional sungguhan (pakai `test/operasional-tiruan.js`). Tidak commit per tugas (aturan Lutfi); satu commit rilis setelah izin.
- Migrasi ke `finance`, push, dan hapus data production hanya dengan izin Lutfi; migrasi dipasang sebelum push.

## Keputusan builder (dicatat juga di ledger sebagai Ruling)

1. **Pencocokan mutasi bank dengan pembayaran Operasional ditunda ke langkah 2** (Rekening Koran), karena mutasi belum
   bisa diunggah. Langkah 4 ini: jurnal otomatis + pratinjau.
2. **Satu jurnal per kejadian** (pasangan `pindah_dokumen` = satu jurnal), `tipe = 'operasional'`, `nomor` = nomor dari
   Operasional. Indeks nomor unik dikecualikan untuk tipe ini, karena pembayaran memakai nomor dokumennya.
3. **Sidik per bulan menggantikan `diubah_sejak`.** Jawaban `/kejadian` selalu lengkap, jadi EATS selalu menghitung ulang
   dan hanya menulis bulan yang sidiknya berbeda. Hasilnya sama dengan spec (tidak menulis kalau tidak berubah), dan
   perubahan pemetaan ikut terbawa. `diubah_sejak` tidak dikirim.
4. **Log Aktivitas untuk setiap bulan yang ditulis ulang; pemberitahuan hanya untuk bulan terkunci.** Bulan terbuka
   berubah setiap hari karena penjualan baru, jadi pemberitahuan di sana hanya jadi bising.
5. **Rekening:** pemetaan per `id` rekening Operasional > cocok otomatis bank + 4 digit terakhir (tepat satu akun Kas &
   Bank aktif) > belum terpasang = masalah yang menghentikan sinkron. Tunai → akun pemetaan `kas_tunai`. Tanpa rekening
   (data lama) → rekening utama.
6. **Pemetaan Operasional** ada di modul Pengaturan (khusus Administrator).
7. **Pratinjau** selalu 1 November–31 Desember 2026, dihitung seakan buku mulai 1 November 2026. Pratinjau hanya
   menyimpan daftar rekening yang terlihat (bukan jurnal).
8. **Sinkron malam** lewat Vercel Cron pukul 18.00 UTC (01.00 WIB) dengan env `CRON_SECRET` yang dipasang Lutfi.
9. **Tes memiliki semua jurnal `operasional` di `finance_uji`**: tes menolak jalan kalau sebelum mulai sudah ada jurnal
   tipe itu, lalu membersihkannya di akhir.

## Review Focus

1. Pembayaran yang tanggalnya dipindah dari Januari ke Februari di Operasional → kedua bulan ditulis ulang, tidak ada jurnal dobel atau tertinggal. (Task 5, tes `pindah tanggal`)
2. Pemetaan diubah setelah sinkron (misalnya akun Ongkir diganti) padahal data Operasional sama → sinkron berikutnya menulis ulang bulan terkait. (Task 5, tes `pemetaan berubah`)
3. Akun hasil pemetaan kemudian dinonaktifkan atau diberi sub akun → sinkron berhenti dengan pesan biasa, bukan galat database. (Task 3/4, tes `akun pemetaan tidak bisa dipakai`)
4. Tombol "Sinkronkan sekarang" ditekan saat sinkron malam berjalan → yang kedua ditolak 409, tidak ada tulis dobel; sinkron yang macet lebih dari 15 menit diambil alih. (Task 5)
5. Retur atau pembayaran 2027 untuk dokumen 2026 → dijurnal, dan cek per dokumen dilewati untuk dokumen itu (tidak ada peringatan palsu). (Task 3)

---

### Task 1: Migrasi 007

**Files:**
- Create: `server/migrations/007_jurnal_otomatis.sql`
- Test: `server/test/migrasi-007.test.js`

**Interfaces:**
- Produces (tabel/kolom):
  - `jurnal.tipe` boleh `'operasional'` (constraint `jurnal_tipe_check` diganti, pola sama dengan 005).
  - `jurnal.kejadian_jenis text` check in (`tagihan`,`retur`,`pembayaran`,`pengembalian`,`pindah_dokumen`), `jurnal.kejadian_id uuid`, `jurnal.url_operasional text`; check `(tipe = 'operasional') = (kejadian_jenis is not null and kejadian_id is not null)`; unique index `jurnal_kejadian_unik (kejadian_jenis, kejadian_id) where tipe = 'operasional'`.
  - `jurnal_nomor_unik` dibuat ulang `where nomor is not null and tipe <> 'operasional'`.
  - `jurnal_baris.dokumen_operasional_id uuid` (diisi di baris Piutang).
  - Akun `400005 Pendapatan Ongkir` (tipe `pendapatan`, induk `4000`), hanya kalau kode itu belum ada.
  - `pemetaan_operasional (kunci text pk, akun_id uuid → akun restrict, departemen_id uuid → departemen restrict, diubah_oleh uuid → pengguna set null, diubah_at timestamptz default now())`; kunci check in (`piutang`,`penjualan`,`diskon`,`ongkir`,`lainnya`,`retur`,`kas_tunai`,`segmen:maklon`,`segmen:retail`,`segmen:horeca`,`segmen:modern_trade`); `segmen:*` hanya `departemen_id`, lainnya hanya `akun_id`. Isi bawaan: 110201, 400001, 400004, 400005, 700002, 400003, 110101; segmen dipasangkan ke departemen menurut `lower(nama)` (`maklon`, `retail`, `horeca`, `modern trade`), tidak ketemu = null.
  - `rekening_operasional (id uuid pk, bank text not null default '', nomor_akhir text not null default '', akun_id uuid → akun restrict null, terlihat_at timestamptz not null default now(), diubah_oleh uuid → pengguna set null, diubah_at timestamptz)`.
  - `sinkron_operasional (id bigint identity pk, cara text check in ('tombol','malam'), oleh_nama text not null, mulai_at timestamptz default now(), selesai_at timestamptz, hasil text not null check in ('berjalan','berhasil','gagal','belum_mulai'), generated_at text, bulan_ditulis text[] not null default '{}', pesan text not null default '', masalah jsonb not null default '[]', peringatan jsonb not null default '[]')`; unique index `sinkron_satu_berjalan on sinkron_operasional ((true)) where hasil = 'berjalan'`.
  - `pemberitahuan_operasional (id bigint identity pk, bulan date not null, sinkron_id bigint → sinkron_operasional, ringkasan jsonb not null, dibuat_at timestamptz default now(), dibaca_oleh uuid → pengguna set null, dibaca_oleh_nama text, dibaca_at timestamptz)`.

- [ ] **Step 1: Tulis tes yang gagal** — `migrasi-007.test.js` (pola `migrasi-006.test.js`), dalam transaksi yang di-rollback:
  - `jurnal tipe operasional diterima dan dua jurnal operasional boleh bernomor sama`;
  - `jurnal_umum dengan nomor kembar tetap ditolak` (23505);
  - `kejadian yang sama tidak bisa dijurnal dua kali` (23505 pada `(kejadian_jenis, kejadian_id)`);
  - `jurnal operasional tanpa kejadian_jenis ditolak` (23514);
  - `akun 400005 Pendapatan Ongkir ada di bawah 4000`;
  - `pemetaan bawaan`: `piutang→110201`, `penjualan→400001`, `diskon→400004`, `ongkir→400005`, `lainnya→700002`, `retur→400003`, `kas_tunai→110101`, `segmen:maklon` → departemen "Maklon";
  - `hanya satu sinkron berjalan` (insert dua `hasil='berjalan'` → 23505).
- [ ] **Step 2:** `cd server && npm run uji -- --test-name-pattern=migrasi-007` → FAIL (tabel/kolom belum ada).
- [ ] **Step 3:** Tulis `007_jurnal_otomatis.sql` (kepala komentar pola 005, tanpa nama schema), pasang ke `finance_uji`: `DB_SCHEMA=finance_uji npm run migrate` (cara yang sama dengan 006).
- [ ] **Step 4:** Tes 007 → PASS; `npm run uji` → semua lulus.

### Task 2: Penghubung `/kejadian` dan tiruan

**Files:**
- Modify: `server/src/features/operasional/operasional.klien.js`
- Modify: `server/test/operasional-tiruan.js`
- Test: `server/test/operasional-klien.test.js` (tambah)

**Interfaces:**
- Produces: `ambilOperasional(jenis, { query = {}, batasMs = 20000, periksa = null, cadangan = true })` — `JALUR.kejadian = "/api/eaats/kejadian"`; `query` dijadikan query string (`URLSearchParams`); bentuk sah per jenis: `piutang` seperti sekarang; `kejadian` = `ok === true`, `generated_at` teks, `tagihan`/`retur`/`pembayaran`/`pengembalian`/`cek`/`cek_dokumen` array. `cadangan: false` → tidak membaca/menulis `operasional_cadangan`; tidak terhubung → lempar `OPERASIONAL_TIDAK_TERHUBUNG`.
- Produces (tiruan): `mulaiTiruan({ ..., kejadian })` melayani `/api/eaats/kejadian`: menyaring keempat daftar menurut `tanggal` dalam `[dari, sampai]`, `cek_dokumen` hanya dokumen yang tersentuh, mengisi `dari`/`sampai`/`generated_at`; mencatat `permintaan` (array `{ jalur, query }`). `contohKejadian(override)` = data penuh yang konsisten (`cek` semua lolos, `cek_dokumen` dihitung dengan `hitungCekDokumen(kejadian)`), berisi kejadian Januari–Februari 2027 dan November–Desember 2026 (lihat Task 3 untuk isinya). CLI tetap melayani piutang + kejadian.

- [ ] **Step 1: Tes gagal** di `operasional-klien.test.js`:
  - `kejadian mengirim dari dan sampai sebagai query` → `t.permintaan.at(-1).query` = `{ dari: "2027-01-01", sampai: "2027-01-31" }`;
  - `kejadian tanpa cadangan: tidak terhubung → 502 OPERASIONAL_TIDAK_TERHUBUNG` (walau `operasional_cadangan` punya baris `kejadian`… tidak boleh dibaca);
  - `kejadian berisi bentuk piutang dianggap tidak dikenali` → 502 `OPERASIONAL_TIDAK_TERHUBUNG`;
  - `kejadian dengan cek gagal → cekGagal berisi namanya`.
- [ ] **Step 2:** Jalankan → FAIL. **Step 3:** Implementasi. **Step 4:** Jalankan file itu dan seluruh suite → PASS.

### Task 3: Pembaca dan penyusun jurnal (fungsi murni)

**Files:**
- Create: `server/src/features/jurnal-otomatis/kejadian.baca.js`
- Create: `server/src/features/jurnal-otomatis/susun.js`
- Test: `server/test/jurnal-otomatis-susun.test.js`

**Interfaces:**
- Produces: `bacaKejadian(data) → Kejadian`; `gabungPotongan(dataList) → data` (gabung beberapa jawaban: daftar disambung lalu dedup per `id`, `cek_dokumen` dedup per `id_dokumen`, `cek` disambung, `generated_at` = yang paling awal). Kejadian: `{ generated_at, tagihan[], retur[], pembayaran[], pengembalian[], cek_dokumen[], rekening: Map<id,{bank,nomor_akhir}> }`; setiap rupiah jadi sen `BigInt`. Menolak (AppError 502 `OPERASIONAL_TIDAK_DIKENALI`, pesan "Isi data kejadian dari Operasional tidak bisa dibaca.") bila: `id`/`tanggal`/`nomor` kosong, tanggal bukan `YYYY-MM-DD`, rupiah bukan bilangan bulat ≥ 0, `segmen` di luar `SEGMEN` (impor dari `umur-piutang.service.js`, `"tanpa"` tidak termasuk), `metode` di luar `transfer|tunai|pindah_dokumen|null`, `status` di luar `menunggu|dikonfirmasi`, atau `nilai_barang − diskon + Σbiaya ≠ total`.
- Produces: `susunJurnalOtomatis(k, { mulaiBuku, pemetaan }) → { jurnal: JurnalOtomatis[], masalah: string[], peringatan: Peringatan[] }`.
  - `JurnalOtomatis = { jenis, kejadian_id, nomor, tanggal, keterangan, url_operasional, baris: [{ akun_id, debit, kredit, departemen_id, catatan, otomatis, dokumen_operasional_id }] }` (debit/kredit sen `BigInt`, baris bernilai 0 tidak dibuat).
  - `Pemetaan = { akun: { piutang, penjualan, diskon, ongkir, lainnya, retur, kas_tunai }, akunInfo: Map<akun_id,{kode,nama,tipe,nonaktif,punya_anak}>, segmen: { maklon, retail, horeca, modern_trade }, rekeningUtama, rekening: Map<id, akun_id|null>, akunBank: [{ id, bank_nama, nomor_rekening_akhir }] }` (dibuat Task 4; tes membuatnya langsung).
  - Lini bisnis: semua baris diberi `pemetaan.segmen[segmen] ?? null`, kecuali baris Kas & Bank (`departemen_id: null`, `otomatis: true`), supaya Arus Kas per lini bisnis membaca baris lawannya.
  - Keterangan: tagihan `Penjualan ${nomor} ke ${customer.nama}`; retur `Retur ${nomor} untuk ${dokumen.nomor} (${customer.nama})`; pembayaran `Pembayaran ${dokumen.nomor} dari ${customer.nama}`; pengembalian `Pengembalian uang ${dokumen.nomor} ke ${customer.nama}`; pindah `Pindah uang ${dokA} ke ${dokB} (${customer.nama})`. Catatan baris biaya = `nama` biaya.
  - Masalah (menghentikan sinkron): akun pemetaan kosong → `Akun untuk ${LABEL} belum diatur di Pengaturan › Pemetaan Operasional.`; akun pemetaan nonaktif atau punya sub akun → `Akun ${kode} ${nama} untuk ${LABEL} tidak bisa dipakai (nonaktif atau akun induk). Ganti di Pengaturan › Pemetaan Operasional.`; rekening tak terpasang → `Rekening ${bank} nomor akhir ${nomor_akhir} dari Operasional belum dipasangkan ke akun Kas & Bank. Atur di Pengaturan › Pemetaan Operasional.`; `pindah_dokumen` tanpa pasangan → `Pasangan pindah dokumen ${nomor} tidak ditemukan.` Masalah unik (tanpa duplikat). LABEL: `piutang` "Piutang Usaha", `penjualan` "Penjualan", `diskon` "Diskon Penjualan", `ongkir` "Pendapatan Ongkir", `lainnya` "Pendapatan Lain-lain", `retur` "Retur Penjualan", `kas_tunai` "Kas (tunai)".
  - Peringatan: `{ jenis: "dokumen_batal_dibayar", nomor, url_operasional, customer, jumlah }` untuk dokumen batal dengan (bayar dikonfirmasi − kembali tidak batal) > 0 di data yang diterima.
- Produces: `cekDokumen(jurnal, k, { mulaiBuku, akunPiutang }) → Peringatan[]` — untuk setiap `cek_dokumen` yang tagihannya ada di `k.tagihan` dengan tanggal ≥ `mulaiBuku`: hitungan EATS = Σ(debit − kredit) baris `akun_id = akunPiutang` dengan `dokumen_operasional_id = id_dokumen`; dibandingkan `sisa_rp − harus_dikembalikan_rp`; beda → `{ jenis: "cek_dokumen", nomor, url_operasional, menurut_eats, menurut_operasional }` (teks desimal).

Isi `contohKejadian` (dipakai di sini dan tes berikutnya; id uuid tetap): customer C1 "PT Maju Rasa", C2 "Resto Sederhana"; rekening R1 `{ id, bank: "BCA", nomor_akhir: "1234" }`.
- CO `01/boomboo/I/2027` C1 maklon 2027-01-05: nilai_barang 1.000.000, diskon 50.000, biaya ongkir 150.000 ("Ongkos kirim Paxel") dan lainnya 50.000 ("Biaya kemasan"), total 1.150.000.
- Pembayaran CO itu 2027-01-10 transfer R1 dikonfirmasi 1.150.000; satu bukti `menunggu` 100.000.
- Invoice PO `01-Boomboo-PO/I/2027` C2 horeca 2027-01-20 total 2.000.000; retur `NR-01/I/2027` 2027-02-03 300.000; pembayaran tunai 2027-02-05 700.000.
- CO `09/boomboo/XII/2026` C1 retail 2026-12-20 total 500.000 (dokumen sebelum buku); pembayaran 2027-01-15 metode `null` rekening `null` 500.000.
- CO `02/boomboo/I/2027` C1 segmen null 2027-01-25 total 400.000, `batal_at` 2027-01-28, pembayaran transfer R1 2027-01-26 400.000; pengembalian `pindah_dokumen` 2027-02-10 400.000 pasangan pembayaran `pindah_dokumen` ke CO `03/boomboo/II/2027` C1 maklon 2027-02-08 total 900.000.
- Satu CO batal `04/boomboo/II/2027` (tidak dijurnal) dan satu retur batal.
- November–Desember 2026 (untuk pratinjau): dua CO (maklon, horeca), satu pembayaran transfer, satu retur.

- [ ] **Step 1: Tes gagal** (`jurnal-otomatis-susun.test.js`, murni, tanpa database):
  - `tagihan CO: Piutang 1.150.000 dan Diskon 50.000 di debit; Penjualan 1.000.000, Ongkir 150.000, Lain-lain 50.000 di kredit; lini bisnis Maklon; dokumen di baris Piutang`;
  - `tagihan batal tidak dijurnal`; `retur batal tidak dijurnal`;
  - `dokumen sebelum buku: tagihan tidak dijurnal, pembayarannya di 2027 dijurnal ke rekening utama`;
  - `pembayaran menunggu dilewati; transfer ke akun pemetaan rekening; tunai ke Kas; cocok otomatis BCA 1234`;
  - `rekening tak terpasang menjadi masalah yang menyebut bank dan nomor akhir`;
  - `retur: Retur Penjualan di debit, Piutang di kredit`;
  - `pengembalian transfer: Piutang di debit, Bank rekening asal di kredit`;
  - `pindah dokumen: satu jurnal Piutang CO asal di debit dan Piutang CO tujuan di kredit, tanpa Kas & Bank`;
  - `pasangan pindah dokumen yang batal tidak dijurnal`;
  - `segmen kosong: tanpa lini bisnis`; `baris Kas & Bank tanpa lini bisnis dan otomatis`;
  - `akun pemetaan kosong menjadi masalah berlabel`; `akun pemetaan tidak bisa dipakai` (nonaktif / punya anak);
  - `pembayaran atas dokumen batal tetap dijurnal dan memberi peringatan dokumen_batal_dibayar`;
  - `setiap jurnal seimbang` (Σdebit = Σkredit untuk semua jurnal contoh);
  - `cekDokumen cocok tanpa peringatan; pembayaran dihilangkan → peringatan dengan kedua angka; dokumen 2026 dilewati`;
  - `bacaKejadian menolak rupiah pecahan, rupiah negatif, segmen asing, nomor kosong, total tidak cocok` (masing-masing 502 `OPERASIONAL_TIDAK_DIKENALI`);
  - `gabungPotongan tidak menduplikasi kejadian yang muncul di dua potongan`.
- [ ] **Step 2:** Jalankan → FAIL. **Step 3:** Implementasi. **Step 4:** File itu + suite → PASS.

### Task 4: Pemetaan Operasional (server)

**Files:**
- Create: `server/src/features/jurnal-otomatis/pemetaan.service.js`, `server/src/features/jurnal-otomatis/pemetaan.routes.js`
- Modify: `server/src/shared/akses/menu.js` (Pengaturan + `{ kode: "pemetaan_operasional", nama: "Pemetaan Operasional", jenis: "pengaturan", path: "/pengaturan/pemetaan-operasional" }`), `server/src/app.js` (`api.use("/pemetaan-operasional", pemetaanOperasionalRouter)`)
- Test: `server/test/pemetaan-operasional.test.js`

**Interfaces:**
- Produces: `muatPemetaan(db = pool) → Pemetaan` (bentuk di Task 3; `rekeningUtama` dari `perusahaan.akun_rekening_utama_id`; `akunBank` = akun `kas_bank` aktif tanpa anak).
- Produces: `catatRekeningTerlihat(db, rekeningMap)` — upsert `id, bank, nomor_akhir, terlihat_at = now()`, tidak menyentuh `akun_id`.
- Produces: `GET /api/pemetaan-operasional` (`wajibMasuk, hanyaAdmin`) → `{ akun: [{ kunci, label, akun_id, akun_nama, tipe_boleh }], segmen: [{ kunci, label, departemen_id, departemen_nama }], rekening: [{ id, bank, nomor_akhir, akun_id, akun_nama, otomatis_id, otomatis_nama, terlihat_at }] }`. Label segmen: Maklon, Retail, HORECA, Modern Trade.
- Produces: `PUT /api/pemetaan-operasional` body `{ akun: {kunci: uuid}, segmen: {kunci: uuid|null}, rekening: {id: uuid|null} }` → simpan + `catatLog` (`menu: "pemetaan_operasional"`, `tindakan: "ubah"`, potret label → "kode nama"). Tipe boleh: `piutang` = `piutang_usaha`; `penjualan`/`diskon`/`ongkir`/`retur` = `pendapatan`; `lainnya` = `pendapatan` atau `pendapatan_lainnya`; `kas_tunai` dan rekening = `kas_bank`. Akun nonaktif atau punya sub akun ditolak 400. Rekening id yang tidak ada di `rekening_operasional` ditolak 400.

- [ ] **Step 1: Tes gagal:** `GET bawaan berisi tujuh akun dan empat lini bisnis`; `PUT menyimpan dan tercatat di Log Aktivitas`; `PUT menolak akun Penjualan bertipe beban`; `PUT menolak akun induk dan akun nonaktif`; `rekening: cocok otomatis tampil sebagai otomatis_id; pemetaan eksplisit menang`; `bukan administrator → 403`. Tes memulihkan isi `pemetaan_operasional` dan `rekening_operasional` seperti semula di `after`.
- [ ] **Step 2–4:** FAIL → implementasi → PASS (file + suite).

### Task 5: Sinkron ke Buku Besar

**Files:**
- Create: `server/src/features/jurnal-otomatis/sinkron.service.js`, `server/src/features/jurnal-otomatis/jurnal-otomatis.routes.js`
- Modify: `server/src/features/jurnal/jurnal.service.js` (`NAMA_TIPE_JURNAL.operasional = "Jurnal Otomatis"`), `server/src/shared/akses/menu.js` (Penjualan + `{ kode: "jurnal_otomatis", nama: "Jurnal Otomatis", jenis: "transaksi", path: "/penjualan/jurnal-otomatis", aksi: ["lihat","ubah"], keteranganAksi: { lihat: "Melihat jurnal otomatis, pemberitahuan, dan pratinjau dari aplikasi Operasional", ubah: "Menjalankan sinkron dan menandai pemberitahuan sudah dibaca" } }`), `server/src/app.js`, `server/vercel.json` (`"crons": [{ "path": "/api/jurnal-otomatis/malam", "schedule": "0 18 * * *" }]`), `.env.example` (`CRON_SECRET=` dengan komentar), `server/test/bantu.js` (bersihkan tabel baru bila perlu)
- Test: `server/test/jurnal-otomatis-sinkron.test.js`

**Interfaces:**
- Produces: `potongRentang(dari, sampai) → [{ dari, sampai }]` (selisih tiap potongan paling banyak 365 hari, yaitu 366 hari termasuk kedua ujung).
- Produces: `sidikBulan(jurnal[]) → Map<"YYYY-MM", string>` — JSON kanonik per bulan: jurnal diurut `(tanggal, jenis, kejadian_id)`, baris diurut `urutan`, sen sebagai teks. Dipakai untuk jurnal hasil susun dan jurnal tersimpan (dibaca ulang ke bentuk `JurnalOtomatis`).
- Produces: `sinkronkan({ cara, oleh, hariIni = hariIni() }) → { id, hasil, bulan_ditulis, pesan, masalah, peringatan, generated_at }`:
  1. Tandai sinkron `berjalan` > 15 menit sebagai `gagal` ("Terhenti sebelum selesai."), lalu insert baris `berjalan`; 23505 → AppError 409 `SINKRON_BERJALAN` "Sinkron sedang berjalan. Tunggu sampai selesai, lalu coba lagi."
  2. `hariIni < mulai_periode` → `belum_mulai`, pesan "Buku EATS dimulai ${tanggalPanjang(mulai)}. Sebelum itu sinkron belum membukukan apa pun.", tanpa memanggil Operasional.
  3. Ambil `kejadian` per potongan `[mulai_periode, hariIni]` (`cadangan: false`); `cekGagal` → `gagal`, pesan "Cek dari Operasional tidak lolos: … Laporkan ke Lutfi."; galat sambungan → `gagal` dengan pesan galatnya.
  4. `gabungPotongan` → `bacaKejadian` → `catatRekeningTerlihat` → `muatPemetaan` → `susunJurnalOtomatis({ mulaiBuku: mulai_periode })`; ada masalah → `gagal` dengan `masalah`.
  5. Bandingkan `sidikBulan` hasil vs tersimpan untuk setiap bulan dari `mulai_periode` sampai bulan `hariIni`; dalam satu `dalamTransaksi`: untuk tiap bulan berbeda hapus jurnal `operasional` bulan itu, tulis jurnal baru (`status 'disetujui'`, `total` = Σdebit, `dibuat_oleh` null, `urutan` 1..n), `catatLog` (`tindakan "ubah"`, `menu "jurnal_otomatis"`, `referensi "Jurnal otomatis ${bulanTahun}"`, `tanggalTransaksi` hari pertama bulan, `sebelum`/`sesudah` = `{ Bulan, "<Jenis> <nomor>": "Rp …" }` hanya untuk label yang berubah, hilang = "—"); bulan terkunci (`kunci_sampai ≥ hari pertama bulan`) juga insert `pemberitahuan_operasional` dengan `ringkasan = [{ label, sebelum, sesudah, url_operasional }]`. Tidak memanggil `pastikanTanggalTerbuka`. Pelaku log untuk `cara 'malam'` = `{ id: null, nama: "Sinkron otomatis setiap malam", email: "" }`.
  6. `peringatan` = peringatan susun + `cekDokumen`; tutup baris `berhasil` dengan `bulan_ditulis`, `generated_at`.
- Produces (routes, `/api/jurnal-otomatis`):
  - `GET /malam` (sebelum `wajibMasuk`): `CRON_SECRET` kosong → 503 `CRON_BELUM_DIPASANG`; header `Authorization` bukan `Bearer <CRON_SECRET>` (bandingkan `timingSafeEqual`) → 403; benar → `sinkronkan({ cara: "malam" })`.
  - `GET /status` (lihat) → `{ mulai_periode, kunci_sampai, terakhir: Run|null, terakhir_berhasil: Run|null }`.
  - `POST /sinkron` (ubah) → hasil sinkron.
  - `GET /jurnal?bulan=YYYY-MM&halaman=` (lihat) → `{ baris: [{ id, jenis, nomor, tanggal, keterangan, total, url_operasional }], jumlah, halaman, ukuran }`; `GET /jurnal/:id` (lihat) → kepala + `baris` (akun, departemen, debit, kredit, catatan).
  - `GET /pemberitahuan` (lihat) → `{ jumlah, belum_dibaca: [{ id, bulan, dibuat_at, ringkasan }] }`; `POST /pemberitahuan/:id/dibaca` (ubah) → isi `dibaca_oleh`, `dibaca_oleh_nama`, `dibaca_at`.

- [ ] **Step 1: Tes gagal** (`jurnal-otomatis-sinkron.test.js`, tiruan `contohKejadian`, `hariIni` dioper ke `sinkronkan`; `before` menolak jalan kalau sudah ada jurnal `operasional`; `after` menghapus jurnal `operasional`, `pemberitahuan_operasional`, `sinkron_operasional`, `rekening_operasional` buatan tes, dan memulihkan `kunci_sampai` + `pemetaan_operasional`):
  - `potongRentang 2027-01-01 sampai 2028-03-01 menjadi dua potongan`;
  - `sebelum buku dimulai: belum_mulai tanpa memanggil Operasional` (`t.permintaan` kosong);
  - `sinkron pertama menulis Januari dan Februari 2027; semua jurnal seimbang; Laba/Rugi Januari memuat Penjualan 1.000.000 + 2.000.000` (pakai `labaRugi` dari `laporan-keuangan.service.js`);
  - `sinkron kedua dengan data sama tidak menulis apa pun` (`bulan_ditulis` = [], id jurnal sama);
  - `pembayaran Februari dihapus di Operasional → hanya Februari ditulis ulang, Log Aktivitas mencatat sebelum dan sesudah`;
  - `pindah tanggal: pembayaran Januari dipindah ke Februari → kedua bulan ditulis ulang, jumlah jurnal tetap`;
  - `pemetaan berubah: akun Ongkir diganti → Januari ditulis ulang walau data Operasional sama`;
  - `bulan terkunci tetap ditulis ulang dan memunculkan pemberitahuan; bulan terbuka tidak`;
  - `cek Operasional gagal → gagal, jurnal lama tetap`; `rekening tak terpasang → gagal dengan masalah, jurnal lama tetap`; `Operasional tidak terhubung → gagal, jurnal lama tetap`;
  - `sinkron berjalan → 409; sinkron macet lebih dari 15 menit diambil alih`;
  - HTTP: `POST /sinkron tanpa hak ubah → 403`; `GET /malam: tanpa CRON_SECRET 503, kunci salah 403, kunci benar 200`; `PUT /api/jurnal-umum/:id untuk jurnal operasional → 404`; `pemberitahuan ditandai dibaca → jumlah 0`.
- [ ] **Step 2–4:** FAIL → implementasi → PASS (file + suite).

### Task 6: Pratinjau November–Desember 2026

**Files:**
- Create: `server/src/features/jurnal-otomatis/pratinjau.service.js`; route di `jurnal-otomatis.routes.js`
- Test: `server/test/jurnal-otomatis-pratinjau.test.js`

**Interfaces:**
- Consumes: Task 2–4.
- Produces: `GET /api/jurnal-otomatis/pratinjau` (lihat) → `pratinjau()`: ambil `kejadian` `dari=2026-11-01&sampai=2026-12-31` (`cadangan: false`), `catatRekeningTerlihat`, susun dengan `mulaiBuku: "2026-11-01"`, tanpa menulis jurnal. Jawaban `{ diperbarui, dari, sampai, cek_gagal, masalah, peringatan, lini: [{ kunci, nama }], bulan: [{ kunci, nama, akun: [{ akun_id, akun, per_lini: { [kunciLini]: { debit, kredit } }, debit, kredit }] }], dokumen: { diperiksa, cocok }, jurnal: [{ jenis, nomor, tanggal, keterangan, url_operasional, baris: [{ akun, lini, debit, kredit }] }] }`. `kunciLini` = id departemen atau `"tanpa"`. Cek gagal → angka tetap dihitung tetapi `cek_gagal` terisi (layar menampilkan peringatan, bukan angka "benar").
- [ ] **Step 1: Tes gagal:** `pratinjau meminta 1 November–31 Desember 2026`; `ringkasan November memuat Penjualan per lini bisnis`; `tidak ada jurnal yang tersimpan` (hitung `jurnal` sebelum = sesudah); `rekening yang terlihat tercatat`; `cek gagal diteruskan sebagai cek_gagal`; `tanpa hak lihat → 403`.
- [ ] **Step 2–4:** FAIL → implementasi → PASS (file + suite).

### Task 7: Layar Pemetaan Operasional

**Files:**
- Create: `client/src/entities/jurnal-otomatis/index.js` (hook: `usePemetaanOperasional`, `useSimpanPemetaan`, `useStatusSinkron`, `useSinkronkan`, `useDaftarJurnalOtomatis(bulan)`, `useJurnalOtomatis(id)`, `usePemberitahuanOperasional(aktif)`, `useTandaiDibaca`, `usePratinjau(aktif)`), `client/src/pages/pemetaan-operasional/PemetaanOperasionalPage.jsx`
- Modify: `client/src/app/router/rute.jsx`, `client/src/widgets/app-shell/model/ikon.js` (CRLF; ikon + keterangan untuk `pemetaan_operasional` dan `jurnal_otomatis`)

- [ ] Tiga section bersusun: "Akun untuk jurnal otomatis" (tujuh baris, `PilihAkun` dengan `tipe` dari `tipe_boleh`), "Lini bisnis" (Select departemen + "Tanpa lini bisnis"), "Rekening dari aplikasi Operasional" (bank + "nomor akhir 1234", Select akun Kas & Bank, tulisan "Otomatis: …" atau "Belum dipasangkan"; kosong → "Daftar rekening terisi setelah sinkron atau pratinjau pertama."). Tombol "Simpan pemetaan", toast "Pemetaan tersimpan." Skeleton saat memuat.
- [ ] Verifikasi: `cd client && npm run build` lulus.

### Task 8: Layar Jurnal Otomatis, pita Dashboard, lencana

**Files:**
- Create: `client/src/pages/jurnal-otomatis/JurnalOtomatisPage.jsx` + `ui/` (StatusSinkron, Pemberitahuan, DaftarJurnalOtomatis, Pratinjau)
- Modify: `client/src/entities/jurnal/index.js` (`NAMA_TIPE.operasional = "Jurnal Otomatis"`, `ALAMAT_MENU.operasional = "/penjualan/jurnal-otomatis"`), `client/src/widgets/app-shell/ui/AppShell.jsx` (lencana `jurnal_otomatis` = jumlah pemberitahuan), `client/src/pages/ringkasan/RingkasanPage.jsx` (pita), `client/src/app/router/rute.jsx`

- [ ] Section bersusun:
  1. Kepala: "Jurnal Otomatis", "Penjualan, retur, dan pembayaran dari aplikasi Operasional dibukukan otomatis.", tulisan wajib "Data ini hanya bisa diubah di aplikasi Operasional".
  2. Status: "Sinkron terakhir", hasil, "Bulan yang ditulis ulang", tombol "Sinkronkan sekarang" (hanya hak ubah; toast "Sinkron selesai: 2 bulan ditulis ulang." / "Sinkron selesai: tidak ada yang berubah." / pesan galat). Sebelum buku dimulai: "Buku EATS dimulai 1 Januari 2027. Sebelum tanggal itu sinkron belum membukukan apa pun; pakai pratinjau di bawah untuk uji coba."
  3. Masalah (merah, dengan tautan ke Pemetaan Operasional untuk administrator) dan peringatan (kuning, tombol "Buka di Operasional").
  4. Pemberitahuan bulan terkunci: tabel Dokumen | Sebelum | Sesudah, tombol "Tandai sudah dibaca".
  5. Daftar jurnal: pilihan bulan, tabel di lg+ dan kartu di bawah lg; klik membuka rincian (Sheet) berisi baris akun, lini bisnis, debit, kredit, tulisan wajib, dan "Buka di Operasional". Dukung `?buka=<id>` dari Histori Bank/Buku Besar.
  6. Pratinjau November–Desember 2026: tombol "Tampilkan pratinjau" (memanggil Operasional, bisa sampai 20 detik; skeleton), pilihan lini bisnis (Semua, Maklon, Retail, HORECA, Modern Trade, Tanpa lini bisnis), tabel per bulan (akun, debit, kredit), "Cocok per dokumen: X dari Y", daftar jurnal (bisa dibuka-tutup), dan keterangan "Pratinjau tidak disimpan ke Buku Besar."
- [ ] Pita Dashboard (hanya kalau punya hak lihat `jurnal_otomatis` dan jumlah > 0): "Ada {n} bulan terkunci yang jurnal otomatisnya ditulis ulang karena data di Operasional berubah." + tautan "Lihat selisihnya".
- [ ] Verifikasi: `npm run build` lulus.

### Task 9: Cek di browser lokal, catatan, tinjauan akhir

- [ ] Jalankan backend lokal (port selain 4000/5173) dengan `OPERASIONAL_API_URL` ke tiruan CLI (`node test/operasional-tiruan.js <port>`), frontend Vite di port lain. Akun uji `@uji.test` sementara (dihapus setelahnya).
- [ ] Cek di 390 / 820 / 1366 px: Pemetaan (simpan, toast), Jurnal Otomatis (sinkron sebelum 2027 = belum_mulai; pratinjau tampil, saringan lini bisnis, tanpa geser samping), rincian jurnal, pita Dashboard (sisipkan pemberitahuan uji lalu hapus). Matikan server per PID.
- [ ] `docs/PROGRESS.md` entri 2026-11-30 (yang dibangun, bukti, yang belum, ruling, minor tertunda); `.env.example` `CRON_SECRET`.
- [ ] Tinjauan akhir seluruh branch oleh peninjau terpisah (model paling mampu), perbaikan Critical/Important dengan tes RED→GREEN.
- [ ] Laporan ke Lutfi (lewat sesi asisten-61, maksimal 6 baris) + minta izin: migrasi 007 ke `finance`, pasang `CRON_SECRET` di Vercel `eats-dashboard-server`, commit dan push.
