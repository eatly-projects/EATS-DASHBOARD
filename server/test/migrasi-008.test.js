// Migrasi 008: jurnal otomatis untuk pembayaran invoice tanpa CO (kontrak Operasional bagian 15, §100).
import test, { after } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { pool } from "../src/shared/db/pool.js";
import { pastikanSkemaUji, selesai } from "./bantu.js";

after(selesai);

test("jurnal operasional berjenis invoice_tanpa_co diterima", async () => {
  await pastikanSkemaUji();
  const k = await pool.connect();
  try {
    await k.query("begin");
    await k.query(
      `insert into jurnal (tipe, nomor, tanggal, keterangan, kejadian_jenis, kejadian_id)
       values ('operasional', 'UJI-INV/I/2027', '2027-01-18', 'UJI migrasi 008', 'invoice_tanpa_co', $1)`,
      [crypto.randomUUID()],
    );
    await assert.rejects(
      () => k.query("insert into jurnal (tipe, nomor, tanggal, kejadian_jenis, kejadian_id) values ('operasional', 'UJI-X', '2027-01-18', 'lain', $1)", [crypto.randomUUID()]),
      (e) => e.code === "23514",
    );
  } finally {
    await k.query("rollback").catch(() => {});
    k.release();
  }
});
