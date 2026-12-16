-- ============================================================================
-- 009 — Jurnal otomatis pembelian dan HPP bulanan (rancangan "Pembelian di EATS", tahap E dan G)
--
-- Dijalankan oleh migrations/jalankan.js sebagai peran postgres, dalam satu
-- transaksi, dengan search_path = <DB_SCHEMA>, extensions. Tidak menyebut nama
-- schema, jadi berkas yang sama dipasang ke finance_uji (uji) dan finance.
-- HANYA MENAMBAH: tidak ada data atau akun lama yang diubah atau dihapus.
--
-- Isi:
--   jurnal.kejadian_jenis        + penerimaan_barang, belanja_tunai, invoice_supplier,
--                                  koreksi_invoice_supplier, pembayaran_supplier,
--                                  retur_pembelian, pengembalian_supplier, hpp_bulanan
--   akun                         + 110402 Persediaan Bahan Baku, 110403 Persediaan Packaging (di bawah 1104)
--                                + 600017 Beban Bahan Kebersihan (di bawah 6000)
--   pemetaan_operasional.kunci   + 9 kunci pembelian, dengan isi bawaan
--
-- Kontrak data: Boomboo Operasional docs/INTEGRASI-EAATS.md bagian 11–12 (T417, T449).
-- ============================================================================

-- ── Jenis kejadian jurnal otomatis ─────────────────────────────────────────
-- kejadian_id: penerimaan_barang & belanja_tunai = id Tambah Stok; invoice_supplier = id invoice;
-- koreksi_invoice_supplier = id koreksi; pembayaran_supplier, retur_pembelian, pengembalian_supplier =
-- id baris Operasional-nya; hpp_bulanan = id stok opname akhir bulan.
alter table jurnal drop constraint jurnal_kejadian_jenis_check;
alter table jurnal add constraint jurnal_kejadian_jenis_check
  check (kejadian_jenis in (
    'tagihan', 'retur', 'pembayaran', 'pengembalian', 'pindah_dokumen', 'invoice_tanpa_co',
    'penerimaan_barang', 'belanja_tunai', 'invoice_supplier', 'koreksi_invoice_supplier',
    'pembayaran_supplier', 'retur_pembelian', 'pengembalian_supplier', 'hpp_bulanan'));

-- ── Akun baru (keputusan rancangan: persediaan dipisah dua, kebersihan = beban) ──
insert into akun (kode, nama, tipe, induk_id)
select v.kode, v.nama, i.tipe, i.id
  from (values
    ('110402', 'Persediaan Bahan Baku',   '1104'),
    ('110403', 'Persediaan Packaging',    '1104'),
    ('600017', 'Beban Bahan Kebersihan',  '6000')
  ) as v (kode, nama, induk)
  join akun i on i.kode = v.induk
 where not exists (select 1 from akun where kode = v.kode);

-- ── Pemetaan akun pembelian ────────────────────────────────────────────────
do $$
declare
  nama text;
begin
  for nama in
    select c.conname from pg_constraint c
     where c.conrelid = 'pemetaan_operasional'::regclass and c.contype = 'c' and pg_get_constraintdef(c.oid) like '%kas_tunai%'
  loop
    execute format('alter table pemetaan_operasional drop constraint %I', nama);
  end loop;
end $$;
alter table pemetaan_operasional add constraint pemetaan_operasional_kunci_check
  check (kunci in (
    'piutang', 'penjualan', 'diskon', 'ongkir', 'lainnya', 'retur', 'kas_tunai',
    'persediaan_bahan_baku', 'persediaan_packaging', 'beban_kebersihan', 'hutang_belum_ditagih', 'utang_usaha',
    'ongkir_pembelian', 'diskon_pembelian', 'lainnya_pembelian', 'hpp',
    'segmen:maklon', 'segmen:retail', 'segmen:horeca', 'segmen:modern_trade'));

insert into pemetaan_operasional (kunci, akun_id)
select v.kunci, (select id from akun where kode = v.kode)
  from (values
    ('persediaan_bahan_baku', '110402'), ('persediaan_packaging', '110403'), ('beban_kebersihan', '600017'),
    ('hutang_belum_ditagih', '210203'), ('utang_usaha', '210101'), ('ongkir_pembelian', '600011'),
    ('diskon_pembelian', '500002'), ('lainnya_pembelian', '600016'), ('hpp', '500001')
  ) as v (kunci, kode)
on conflict (kunci) do nothing;
