// Migrasi 007: jurnal otomatis dari aplikasi Operasional (spec §5.3, rencana Tahap 4 Task 1).
// Semua percobaan tulis dijalankan di transaksi yang di-rollback, jadi tidak meninggalkan apa pun.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { kueri, pool } from "../src/shared/db/pool.js";
import { pastikanSkemaUji, selesai } from "./bantu.js";

after(selesai);

async function dalamRollback(kerja) {
  await pastikanSkemaUji();
  const k = await pool.connect();
  try {
    await k.query("begin");
    await kerja(k);
  } finally {
    await k.query("rollback").catch(() => {});
    k.release();
  }
}

const tulisJurnal = (k, { tipe = "operasional", nomor = "UJI-007/I/2027", jenis = "pembayaran", kejadianId = crypto.randomUUID() } = {}) =>
  k.query(
    `insert into jurnal (tipe, nomor, tanggal, keterangan, kejadian_jenis, kejadian_id)
     values ($1, $2, '2027-01-10', 'UJI migrasi 007', $3, $4) returning id`,
    [tipe, nomor, tipe === "operasional" ? jenis : null, tipe === "operasional" ? kejadianId : null],
  );

const galatKode = (kode) => (e) => e.code === kode;

test("jurnal tipe operasional diterima dan dua jurnal operasional boleh bernomor sama", () =>
  dalamRollback(async (k) => {
    await tulisJurnal(k);
    await tulisJurnal(k);
    const { rows } = await k.query("select count(*)::int as n from jurnal where nomor = 'UJI-007/I/2027'");
    assert.equal(rows[0].n, 2);
  }));

test("jurnal_umum dengan nomor kembar tetap ditolak", () =>
  dalamRollback(async (k) => {
    await tulisJurnal(k, { tipe: "jurnal_umum", nomor: "UJI-007-JU" });
    await assert.rejects(() => tulisJurnal(k, { tipe: "jurnal_umum", nomor: "UJI-007-JU" }), galatKode("23505"));
  }));

test("kejadian yang sama tidak bisa dijurnal dua kali", () =>
  dalamRollback(async (k) => {
    const id = crypto.randomUUID();
    await tulisJurnal(k, { kejadianId: id });
    await assert.rejects(() => tulisJurnal(k, { kejadianId: id, nomor: "UJI-007/LAIN" }), galatKode("23505"));
  }));

test("jurnal operasional tanpa kejadian_jenis ditolak", () =>
  dalamRollback(async (k) => {
    await assert.rejects(
      () => k.query("insert into jurnal (tipe, nomor, tanggal) values ('operasional', 'UJI-007-X', '2027-01-10')"),
      galatKode("23514"),
    );
  }));

test("akun 400005 Pendapatan Ongkir ada di bawah 4000", async () => {
  await pastikanSkemaUji();
  const { rows } = await kueri(
    "select a.nama, a.tipe, i.kode as induk from akun a join akun i on i.id = a.induk_id where a.kode = '400005'",
  );
  assert.deepEqual(rows[0], { nama: "Pendapatan Ongkir", tipe: "pendapatan", induk: "4000" });
});

test("pemetaan bawaan", async () => {
  await pastikanSkemaUji();
  const { rows } = await kueri(
    `select p.kunci, a.kode, d.nama as departemen
       from pemetaan_operasional p left join akun a on a.id = p.akun_id left join departemen d on d.id = p.departemen_id`,
  );
  const peta = Object.fromEntries(rows.map((r) => [r.kunci, r.kode ?? r.departemen]));
  assert.equal(peta.piutang, "110201");
  assert.equal(peta.penjualan, "400001");
  assert.equal(peta.diskon, "400004");
  assert.equal(peta.ongkir, "400005");
  assert.equal(peta.lainnya, "700002");
  assert.equal(peta.retur, "400003");
  assert.equal(peta.kas_tunai, "110101");
  assert.equal(peta["segmen:maklon"], "Maklon");
  // 007: 7 akun + 4 lini bisnis; 009 (pembelian) menambah 9 kunci.
  assert.equal(rows.length, 20);
});

test("hanya satu sinkron berjalan", () =>
  dalamRollback(async (k) => {
    const isi = "insert into sinkron_operasional (cara, oleh_nama, hasil) values ('tombol', 'UJI', 'berjalan')";
    await k.query(isi);
    await assert.rejects(() => k.query(isi), galatKode("23505"));
  }));
