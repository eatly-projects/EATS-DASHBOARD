-- ============================================================================
-- 008 — Jurnal otomatis untuk pembayaran invoice tanpa CO (Tahap 4)
--
-- Dijalankan oleh migrations/jalankan.js sebagai peran postgres, dalam satu
-- transaksi, dengan search_path = <DB_SCHEMA>, extensions. Tidak menyebut nama
-- schema, jadi berkas yang sama dipasang ke finance_uji (uji) dan finance.
--
-- Operasional §100 (kontrak INTEGRASI-EAATS.md bagian 15, live 2026-11-30): invoice tanpa CO bukan
-- piutang; setiap pembayaran yang sudah dikonfirmasi dibukukan sebagai uang masuk + penjualan.
--   jurnal.kejadian_jenis   + invoice_tanpa_co
-- ============================================================================

do $$
declare
  nama text;
begin
  for nama in
    select c.conname from pg_constraint c
     where c.conrelid = 'jurnal'::regclass and c.contype = 'c' and pg_get_constraintdef(c.oid) like '%kejadian_jenis%pindah_dokumen%'
  loop
    execute format('alter table jurnal drop constraint %I', nama);
  end loop;
end $$;
alter table jurnal add constraint jurnal_kejadian_jenis_check
  check (kejadian_jenis in ('tagihan', 'retur', 'pembayaran', 'pengembalian', 'pindah_dokumen', 'invoice_tanpa_co'));
