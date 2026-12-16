// Tahap E–F (dan G): sinkron jurnal otomatis dengan data pembelian ke database uji, lalu Cek Pembelian dan
// Saldo Awal Pembelian membaca Buku Besar yang tersimpan. Perlu migrasi 009 terpasang di finance_uji.
// Seperti jurnal-otomatis-sinkron.test.js, tes ini memiliki SEMUA jurnal tipe operasional di finance_uji.
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { kueri } from "../src/shared/db/pool.js";
import { sinkronkan } from "../src/features/jurnal-otomatis/sinkron.service.js";
import { catatRekeningTerlihat } from "../src/features/jurnal-otomatis/pemetaan.service.js";
import { cekPembelianBuku, saldoAwalPembelian } from "../src/features/pembelian/pembelian.cek.service.js";
import { buatPenggunaUji, pastikanSkemaUji, selesai } from "./bantu.js";
import { contohKejadian, mulaiTiruan, REKENING_BCA } from "./operasional-tiruan.js";
import { contohHutang, contohPembelian, I } from "./pembelian-contoh.js";

const ENV_ASLI = { url: process.env.OPERASIONAL_API_URL, kunci: process.env.OPERASIONAL_API_KEY };
let tiruan, asli, sinkronSebelum, pelaku;
const JENIS_BELI = ["penerimaan_barang", "belanja_tunai", "invoice_supplier", "koreksi_invoice_supplier", "pembayaran_supplier", "retur_pembelian", "pengembalian_supplier"];

before(async () => {
  await pastikanSkemaUji();
  const { rows } = await kueri("select count(*)::int as n from jurnal where tipe = 'operasional'");
  if (rows[0].n > 0) throw new Error("finance_uji sudah berisi jurnal otomatis. Hapus dulu sebelum tes ini.");
  const { rows: kunci } = await kueri("select count(*)::int as n from pemetaan_operasional where kunci = 'utang_usaha'");
  if (kunci[0].n === 0) throw new Error("Migrasi 009 belum dipasang di finance_uji.");
  ({ rows: [asli] } = await kueri("select to_char(mulai_periode, 'YYYY-MM-DD') as mulai, kunci_sampai from perusahaan"));
  assert.equal(asli.mulai, "2027-01-01", "tes ini mengira buku dimulai 1 Januari 2027");
  sinkronSebelum = (await kueri("select coalesce(max(id), 0)::bigint as n from sinkron_operasional")).rows[0].n;
  await kueri("update perusahaan set kunci_sampai = null");
  await catatRekeningTerlihat({ query: (...a) => kueri(...a) }, new Map([[REKENING_BCA.id, { bank: "BCA", nomor_akhir: "1234" }]]));
  await kueri("update rekening_operasional set akun_id = (select id from akun where kode = '110102') where id = $1", [REKENING_BCA.id]);
  tiruan = await mulaiTiruan({ kejadian: { ...contohKejadian(), ...contohPembelian() }, hutang: contohHutang });
  process.env.OPERASIONAL_API_URL = tiruan.url;
  process.env.OPERASIONAL_API_KEY = "kunci-uji";
  const admin = await buatPenggunaUji({ peran: "admin" });
  pelaku = { pengguna: { id: admin.id, nama: admin.nama, email: admin.email }, ip: "127.0.0.1" };
});

after(async () => {
  await kueri("delete from pemberitahuan_operasional where sinkron_id > $1", [sinkronSebelum]);
  await kueri("delete from jurnal where tipe = 'operasional'");
  await kueri("delete from sinkron_operasional where id > $1", [sinkronSebelum]);
  await kueri("delete from rekening_operasional where id = $1", [REKENING_BCA.id]);
  await kueri("update perusahaan set kunci_sampai = $1", [asli.kunci_sampai]);
  for (const [k, v] of [["OPERASIONAL_API_URL", ENV_ASLI.url], ["OPERASIONAL_API_KEY", ENV_ASLI.kunci]]) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  await tiruan.tutup();
  await selesai();
});

const saldo = async (kode, sampai) => {
  const { rows } = await kueri(
    `select coalesce(sum(b.kredit - b.debit), 0)::text as n from jurnal_baris b join jurnal j on j.id = b.jurnal_id join akun a on a.id = b.akun_id
      where j.tipe = 'operasional' and a.kode = $1 and j.tanggal <= $2`,
    [kode, sampai],
  );
  return rows[0].n;
};

test("sinkron membukukan pembelian Januari 2027 bersama penjualan; semua seimbang; tanpa peringatan", async () => {
  const r = await sinkronkan({ cara: "tombol", pelaku, hariIni: "2027-02-28" });
  assert.equal(r.hasil, "berhasil", `${r.pesan} ${JSON.stringify(r.masalah)}`);
  assert.deepEqual(r.peringatan, []);
  const { rows } = await kueri(
    `select j.kejadian_jenis, count(*)::int as n, bool_and(t.d = t.k) as seimbang
       from jurnal j join (select jurnal_id, sum(debit) as d, sum(kredit) as k from jurnal_baris group by jurnal_id) t on t.jurnal_id = j.id
      where j.tipe = 'operasional' and j.kejadian_jenis = any($1) group by j.kejadian_jenis`,
    [JENIS_BELI],
  );
  assert.equal(rows.reduce((s, x) => s + x.n, 0), 19);
  assert.ok(rows.every((x) => x.seimbang));
  // Utang Usaha dari jurnal Januari: I2 360.000 + I3 600.000 − bayar I4 200.000 (I4 di saldo awal).
  assert.equal(await saldo("210101", "2027-01-31"), "760000.00");
  // Hutang Pembelian Belum Ditagih: P5 360.000 − invoice I3 600.000 (P6 di saldo awal).
  assert.equal(await saldo("210203", "2027-01-31"), "-240000.00");
  // Tahap G: HPP Januari dari opname 31 Des dan 31 Jan (bahan baku 1.058.000, packaging 475.000).
  const { rows: hpp } = await kueri(
    `select j.nomor, to_char(j.tanggal, 'YYYY-MM-DD') as tanggal, sum(b.debit)::text as debit
       from jurnal j join jurnal_baris b on b.jurnal_id = j.id
      where j.tipe = 'operasional' and j.kejadian_jenis = 'hpp_bulanan' group by j.id`,
  );
  assert.deepEqual(hpp, [{ nomor: "HPP Januari 2027", tanggal: "2027-01-31", debit: "1533000.00" }]);
  const { rows: inv } = await kueri("select count(*)::int as n from jurnal where tipe = 'operasional' and kejadian_jenis = 'invoice_supplier' and kejadian_id = $1", [I.I3]);
  assert.equal(inv[0].n, 1, "invoice Januari untuk barang Desember ikut lewat pengambilan data sebelum buku");
});

test("sinkron kedua tanpa perubahan tidak menulis apa pun", async () => {
  const r = await sinkronkan({ cara: "tombol", pelaku, hariIni: "2027-02-28" });
  assert.equal(r.hasil, "berhasil");
  assert.deepEqual(r.bulan_ditulis, []);
});

test("Cek Pembelian per 31 Januari: per invoice cocok; saldo Utang Usaha beda sebesar saldo awal yang belum diisi", async () => {
  const c = await cekPembelianBuku({ per: "2027-01-31", hariIni: "2027-02-28" });
  assert.equal(c.keadaan, "siap");
  assert.deepEqual(c.beda, []);
  assert.equal(c.ringkas.invoice_dicek, 3);
  assert.equal(c.saldo.utang_usaha.operasional, "1260000.00");
  assert.equal(c.saldo.utang_usaha.selisih, "-500000.00");
  assert.equal(c.saldo.belum_ditagih.selisih, "-850000.00");
  // Sesudah HPP Januari, persediaan EATS hanya beda sebesar saldo awal persediaan (opname 31 Des).
  assert.equal(c.saldo.persediaan_bahan_baku.selisih, "-3000000.00");
  assert.equal(c.saldo.persediaan_packaging.selisih, "-1000000.00");
});

test("Saldo Awal Pembelian per 31 Desember 2026", async () => {
  const s = await saldoAwalPembelian({ hariIni: "2027-02-28" });
  assert.equal(s.sementara, false);
  assert.equal(s.tanggal_saldo_awal, "2026-12-31");
  assert.equal(s.saldo.utang_usaha.operasional, "500000.00");
  assert.equal(s.saldo.belum_ditagih.operasional, "850000.00");
  assert.equal(s.saldo.persediaan_bahan_baku.operasional, "3000000.00");
  assert.equal(s.saldo.persediaan_packaging.operasional, "1000000.00");
  assert.equal(s.rincian.utang.baris.length, 1);
  assert.equal(s.rincian.belum_ditagih.baris.length, 2);
  assert.ok(tiruan.permintaan.some((p) => p.jalur === "/api/eaats/hutang" && p.query.per_tanggal === "2026-12-31"));
});
