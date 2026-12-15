// Pratinjau jurnal otomatis November–Desember 2026 (spec §5.3 "Uji coba Desember"; rencana Tahap 4 Task 6).
// Hitungannya sama dengan sinkron, tetapi tidak menyimpan jurnal apa pun.
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { kueri, pool } from "../src/shared/db/pool.js";
import { catatRekeningTerlihat } from "../src/features/jurnal-otomatis/pemetaan.service.js";
import { buatPenggunaUji, jalankanAplikasi, masuk, panggil, selesai } from "./bantu.js";
import { contohKejadian, mulaiTiruan, REKENING_BCA } from "./operasional-tiruan.js";

const ENV_ASLI = { url: process.env.OPERASIONAL_API_URL, kunci: process.env.OPERASIONAL_API_KEY };
let tiruan, app, cookieAdmin, cookieStaf, dep;

before(async () => {
  await catatRekeningTerlihat(pool, new Map([[REKENING_BCA.id, { bank: "BCA", nomor_akhir: "1234" }]]));
  await kueri("update rekening_operasional set akun_id = (select id from akun where kode = '110102'), terlihat_at = now() - interval '1 day' where id = $1", [
    REKENING_BCA.id,
  ]);
  dep = Object.fromEntries((await kueri("select nama, id from departemen")).rows.map((r) => [r.nama, r.id]));
  tiruan = await mulaiTiruan();
  process.env.OPERASIONAL_API_URL = tiruan.url;
  process.env.OPERASIONAL_API_KEY = "kunci-uji";
  app = await jalankanAplikasi();
  cookieAdmin = await masuk(app.url, await buatPenggunaUji({ peran: "admin" }));
  cookieStaf = await masuk(app.url, await buatPenggunaUji({ peran: "staf" }));
});

after(async () => {
  await kueri("delete from rekening_operasional where id = $1", [REKENING_BCA.id]);
  for (const [k, v] of [["OPERASIONAL_API_URL", ENV_ASLI.url], ["OPERASIONAL_API_KEY", ENV_ASLI.kunci]]) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  await tiruan.tutup();
  await app.tutup();
  await selesai();
});

const lihat = async () => {
  const r = await panggil(app.url, cookieAdmin, "GET", "/jurnal-otomatis/pratinjau");
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body.data;
};
const barisAkun = (bulan, kode) => bulan.akun.find((a) => a.akun.startsWith(`${kode} `));

test("pratinjau meminta 1 November–31 Desember 2026", async () => {
  const d = await lihat();
  assert.deepEqual(tiruan.permintaan.at(-1), { jalur: "/api/eaats/kejadian", query: { dari: "2026-11-01", sampai: "2026-12-31" } });
  assert.equal(d.dari, "2026-11-01");
  assert.equal(d.sampai, "2026-12-31");
  assert.deepEqual(d.cek_gagal, []);
  assert.deepEqual(d.masalah, []);
});

test("ringkasan November memuat Penjualan per lini bisnis", async () => {
  const d = await lihat();
  assert.deepEqual(d.bulan.map((b) => [b.kunci, b.nama]), [["2026-11", "November 2026"], ["2026-12", "Desember 2026"]]);
  const [nov, des] = d.bulan;
  assert.deepEqual(barisAkun(nov, "400001").per_lini[dep.Maklon], { debit: "0.00", kredit: "800000.00" });
  assert.equal(barisAkun(nov, "400005").kredit, "50000.00");
  assert.equal(barisAkun(des, "400001").per_lini[dep.HORECA].kredit, "1200000.00");
  assert.equal(barisAkun(des, "400001").per_lini[dep.Retail].kredit, "500000.00");
  assert.equal(barisAkun(des, "400001").kredit, "1700000.00");
  assert.equal(barisAkun(des, "400003").debit, "200000.00");
  assert.ok(d.lini.some((l) => l.kunci === dep.Maklon && l.nama === "Maklon"));
  assert.deepEqual(d.lini.at(-1), { kunci: "tanpa", nama: "Tanpa lini bisnis" });
  const tagihan = d.jurnal.find((j) => j.nomor === "05/boomboo/XI/2026");
  assert.equal(tagihan.baris[0].akun, "110201 Piutang Usaha");
  assert.equal(tagihan.baris[0].lini, "Maklon");
  assert.equal(tagihan.baris[0].debit, "850000.00");
});

test("tidak ada jurnal yang tersimpan", async () => {
  const hitung = async () => (await kueri("select count(*)::int as n from jurnal")).rows[0].n;
  const sebelum = await hitung();
  await lihat();
  assert.equal(await hitung(), sebelum);
});

test("rekening yang terlihat tercatat", async () => {
  await lihat();
  const { rows } = await kueri("select terlihat_at > now() - interval '1 minute' as baru from rekening_operasional where id = $1", [REKENING_BCA.id]);
  assert.equal(rows[0].baru, true);
});

test("cocok per dokumen: tiga dokumen diperiksa, satu beda karena dibayar sesudah rentang", async () => {
  const d = await lihat();
  assert.deepEqual(d.dokumen, { diperiksa: 3, cocok: 2 });
  assert.deepEqual(
    d.peringatan.map((p) => [p.jenis, p.nomor]),
    [["cek_dokumen", "09/boomboo/XII/2026"]],
  );
});

test("cek gagal diteruskan sebagai cek_gagal", async () => {
  tiruan.ubah({ kejadian: contohKejadian({ cek: [{ nama: "id unik", ok: false }] }) });
  try {
    const d = await lihat();
    assert.deepEqual(d.cek_gagal, ["id unik"]);
    assert.equal(d.bulan.length, 2);
  } finally {
    tiruan.ubah({ kejadian: contohKejadian() });
  }
});

test("tanpa hak lihat → 403", async () => {
  assert.equal((await panggil(app.url, cookieStaf, "GET", "/jurnal-otomatis/pratinjau")).status, 403);
});
