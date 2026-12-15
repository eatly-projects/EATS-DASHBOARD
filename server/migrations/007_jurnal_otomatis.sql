-- ============================================================================
-- 007 — Jurnal otomatis dari aplikasi Operasional (Tahap 4)
--
-- Dijalankan oleh migrations/jalankan.js sebagai peran postgres, dalam satu
-- transaksi, dengan search_path = <DB_SCHEMA>, extensions. Tidak menyebut nama
-- schema, jadi berkas yang sama dipasang ke finance_uji (uji) dan finance.
--
-- Isi:
--   jurnal.tipe                   + operasional (satu jurnal per kejadian Operasional)
--   jurnal                        + kejadian_jenis, kejadian_id, url_operasional
--   jurnal_nomor_unik             dibuat ulang tanpa tipe operasional (pembayaran memakai nomor dokumennya)
--   jurnal_baris                  + dokumen_operasional_id (di baris Piutang Usaha, untuk cek per dokumen)
--   akun                          + 400005 Pendapatan Ongkir
--   pemetaan_operasional          akun dan lini bisnis untuk jurnal otomatis, dengan isi bawaan
--   rekening_operasional          rekening perusahaan yang terlihat di data Operasional + pasangan akunnya
--   sinkron_operasional           catatan setiap sinkron; paling banyak satu yang berjalan
--   pemberitahuan_operasional     bulan terkunci yang ditulis ulang, sampai ditandai sudah dibaca
--
-- Rancangan: docs/superpowers/specs/2026-11-24-kas-bank-dan-sambungan-operasional-design.md §5.3.
-- Kontrak data: C:\projects\boomboo-operations\docs\INTEGRASI-EAATS.md bagian 9–10.
-- ============================================================================

-- ── Tipe jurnal ────────────────────────────────────────────────────────────
alter table jurnal drop constraint jurnal_tipe_check;
alter table jurnal add constraint jurnal_tipe_check
  check (tipe in ('jurnal_umum', 'pencatatan_beban', 'saldo_awal', 'penerimaan', 'pembayaran', 'transfer_bank', 'operasional'));

-- ── Asal jurnal otomatis ───────────────────────────────────────────────────
-- pindah_dokumen: satu jurnal per pasangan; kejadian_id = id pengembalian di dokumen asal.
alter table jurnal
  add column kejadian_jenis  text check (kejadian_jenis in ('tagihan', 'retur', 'pembayaran', 'pengembalian', 'pindah_dokumen')),
  add column kejadian_id     uuid,
  add column url_operasional text,
  add constraint jurnal_operasional_berasal
    check ((tipe = 'operasional') = (kejadian_jenis is not null and kejadian_id is not null));
create unique index jurnal_kejadian_unik on jurnal (kejadian_jenis, kejadian_id) where tipe = 'operasional';

drop index jurnal_nomor_unik;
create unique index jurnal_nomor_unik on jurnal (tipe, nomor) where nomor is not null and tipe <> 'operasional';

alter table jurnal_baris add column dokumen_operasional_id uuid;
create index jurnal_baris_dokumen_operasional on jurnal_baris (dokumen_operasional_id) where dokumen_operasional_id is not null;

-- ── Akun Pendapatan Ongkir (spec §5.3: ongkos kirim yang ditagihkan ke klien) ──
insert into akun (kode, nama, tipe, induk_id)
select '400005', 'Pendapatan Ongkir', i.tipe, i.id
  from akun i
 where i.kode = '4000'
   and not exists (select 1 from akun where kode = '400005');

-- ── Pemetaan akun dan lini bisnis ──────────────────────────────────────────
create table pemetaan_operasional (
  kunci          text primary key check (kunci in (
                   'piutang', 'penjualan', 'diskon', 'ongkir', 'lainnya', 'retur', 'kas_tunai',
                   'segmen:maklon', 'segmen:retail', 'segmen:horeca', 'segmen:modern_trade')),
  akun_id        uuid references akun (id) on delete restrict,
  departemen_id  uuid references departemen (id) on delete restrict,
  diubah_oleh    uuid references pengguna (id) on delete set null,
  diubah_at      timestamptz not null default now(),
  check (case when kunci like 'segmen:%' then akun_id is null else departemen_id is null end)
);

insert into pemetaan_operasional (kunci, akun_id)
select v.kunci, (select id from akun where kode = v.kode and (v.kode <> '400005' or nama = 'Pendapatan Ongkir'))
  from (values
    ('piutang', '110201'), ('penjualan', '400001'), ('diskon', '400004'), ('ongkir', '400005'),
    ('lainnya', '700002'), ('retur', '400003'), ('kas_tunai', '110101')
  ) as v (kunci, kode);

insert into pemetaan_operasional (kunci, departemen_id)
select v.kunci, (select id from departemen where lower(nama) = v.nama limit 1)
  from (values
    ('segmen:maklon', 'maklon'), ('segmen:retail', 'retail'), ('segmen:horeca', 'horeca'),
    ('segmen:modern_trade', 'modern trade')
  ) as v (kunci, nama);

-- ── Rekening perusahaan dari Operasional ───────────────────────────────────
-- Rekening di Operasional tidak bisa dihapus (kontrak bagian 10), jadi id-nya tetap berlaku.
-- akun_id kosong = memakai cocok otomatis (bank + 4 digit terakhir) kalau ada.
create table rekening_operasional (
  id           uuid primary key,
  bank         text not null default '',
  nomor_akhir  text not null default '',
  akun_id      uuid references akun (id) on delete restrict,
  terlihat_at  timestamptz not null default now(),
  diubah_oleh  uuid references pengguna (id) on delete set null,
  diubah_at    timestamptz
);

-- ── Catatan sinkron ────────────────────────────────────────────────────────
create table sinkron_operasional (
  id             bigint generated always as identity primary key,
  cara           text not null check (cara in ('tombol', 'malam')),
  oleh_nama      text not null,
  mulai_at       timestamptz not null default now(),
  selesai_at     timestamptz,
  hasil          text not null check (hasil in ('berjalan', 'berhasil', 'gagal', 'belum_mulai')),
  generated_at   text,
  bulan_ditulis  text[] not null default '{}',
  pesan          text not null default '',
  masalah        jsonb not null default '[]',
  peringatan     jsonb not null default '[]'
);
create unique index sinkron_satu_berjalan on sinkron_operasional ((true)) where hasil = 'berjalan';
create index sinkron_operasional_mulai on sinkron_operasional (mulai_at desc);

-- ── Pemberitahuan bulan terkunci yang ditulis ulang ────────────────────────
create table pemberitahuan_operasional (
  id                bigint generated always as identity primary key,
  bulan             date not null check (extract(day from bulan) = 1),
  sinkron_id        bigint references sinkron_operasional (id) on delete set null,
  ringkasan         jsonb not null,
  dibuat_at         timestamptz not null default now(),
  dibaca_oleh       uuid references pengguna (id) on delete set null,
  dibaca_oleh_nama  text,
  dibaca_at         timestamptz
);
create index pemberitahuan_operasional_belum on pemberitahuan_operasional (dibuat_at desc) where dibaca_at is null;
