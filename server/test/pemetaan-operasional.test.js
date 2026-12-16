// Pemetaan Operasional (rencana Tahap 4 Task 4): akun, lini bisnis, dan rekening untuk jurnal otomatis.
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { kueri, pool } from "../src/shared/db/pool.js";
import { catatRekeningTerlihat, muatPemetaan } from "../src/features/jurnal-otomatis/pemetaan.service.js";
import { buatPenggunaUji, jalankanAplikasi, masuk, panggil, selesai } from "./bantu.js";

let app, cookieAdmin, cookieStaf, pemetaanAsli;
const A = {};
const REK = { otomatis: crypto.randomUUID(), eksplisit: crypto.randomUUID() };

async function akunUji(kode, tipe, { induk = null, nonaktif = false, bank = "", nomor = "" } = {}) {
  const { rows } = await kueri(
    `insert into akun (kode, nama, tipe, induk_id, nonaktif, bank_nama, nomor_rekening_akhir)
     values ($1, $2, $3, $4, $5, $6, $7) returning id`,
    [kode, `UJI ${kode}`, tipe, induk, nonaktif, bank, nomor],
  );
  return rows[0].id;
}

before(async () => {
  ({ rows: pemetaanAsli } = await kueri("select kunci, akun_id, departemen_id from pemetaan_operasional"));
  A.pendapatan = await akunUji("UJI-PDP", "pendapatan");
  A.beban = await akunUji("UJI-BBN", "beban");
  A.induk = await akunUji("UJI-IND", "pendapatan");
  A.anak = await akunUji("UJI-ANK", "pendapatan", { induk: A.induk });
  A.nonaktif = await akunUji("UJI-NON", "pendapatan", { nonaktif: true });
  A.bank = await akunUji("UJI-BNK", "kas_bank", { bank: "UJIBANK", nomor: "5678" });
  A.bank2 = await akunUji("UJI-BNK2", "kas_bank", { bank: "Lain", nomor: "" });
  await catatRekeningTerlihat(
    pool,
    new Map([
      [REK.otomatis, { bank: "UJIBANK", nomor_akhir: "5678" }],
      [REK.eksplisit, { bank: "UJIBANK2", nomor_akhir: "0001" }],
    ]),
  );
  app = await jalankanAplikasi();
  cookieAdmin = await masuk(app.url, await buatPenggunaUji({ peran: "admin" }));
  cookieStaf = await masuk(app.url, await buatPenggunaUji({ peran: "staf" }));
});

after(async () => {
  for (const p of pemetaanAsli) {
    await kueri("update pemetaan_operasional set akun_id = $2, departemen_id = $3 where kunci = $1", [p.kunci, p.akun_id, p.departemen_id]);
  }
  await kueri("delete from rekening_operasional where id = any($1::uuid[])", [[REK.otomatis, REK.eksplisit]]);
  await app.tutup();
  await selesai();
});

const api = (method, jalur, body, cookie = cookieAdmin) => panggil(app.url, cookie, method, jalur, body);

test("GET bawaan berisi tujuh akun penjualan, sembilan akun pembelian, dan empat lini bisnis", async () => {
  const r = await api("GET", "/pemetaan-operasional");
  assert.equal(r.status, 200);
  const { akun, segmen } = r.body.data;
  assert.deepEqual(akun.map((a) => a.kunci), [
    "piutang", "penjualan", "diskon", "ongkir", "lainnya", "retur", "kas_tunai",
    // migrasi 009 (pembelian)
    "persediaan_bahan_baku", "persediaan_packaging", "beban_kebersihan", "hutang_belum_ditagih", "utang_usaha",
    "ongkir_pembelian", "diskon_pembelian", "lainnya_pembelian", "hpp",
  ]);
  assert.equal(akun.find((a) => a.kunci === "hutang_belum_ditagih").akun_nama, "210203 Hutang Pembelian Belum Ditagih");
  assert.equal(akun[0].label, "Piutang Usaha");
  assert.equal(akun[0].akun_nama, "110201 Piutang Usaha");
  assert.deepEqual(akun[0].tipe_boleh, ["piutang_usaha"]);
  assert.deepEqual(akun.find((a) => a.kunci === "lainnya").tipe_boleh, ["pendapatan", "pendapatan_lainnya"]);
  assert.deepEqual(segmen.map((s) => s.label), ["Maklon", "Retail", "HORECA", "Modern Trade"]);
  assert.equal(segmen[0].departemen_nama, "Maklon");
});

test("PUT menyimpan dan tercatat di Log Aktivitas", async () => {
  const r = await api("PUT", "/pemetaan-operasional", { akun: { ongkir: A.pendapatan }, segmen: { retail: null } });
  assert.equal(r.status, 200);
  const baca = (await api("GET", "/pemetaan-operasional")).body.data;
  assert.equal(baca.akun.find((a) => a.kunci === "ongkir").akun_id, A.pendapatan);
  assert.equal(baca.segmen.find((s) => s.kunci === "retail").departemen_id, null);
  const { rows } = await kueri(
    "select sebelum, sesudah from log_aktivitas where menu_kode = 'pemetaan_operasional' order by id desc limit 1",
  );
  assert.equal(rows[0].sesudah["Akun Pendapatan Ongkir"], "UJI-PDP UJI UJI-PDP");
  assert.equal(rows[0].sesudah["Lini bisnis Retail"], "Tanpa lini bisnis");
  assert.equal(rows[0].sebelum["Lini bisnis Retail"], "Retail");
});

test("PUT menolak akun Penjualan bertipe beban", async () => {
  const r = await api("PUT", "/pemetaan-operasional", { akun: { penjualan: A.beban } });
  assert.equal(r.status, 400);
  assert.match(r.body.error.message, /Penjualan/);
});

test("PUT menolak akun induk dan akun nonaktif", async () => {
  assert.equal((await api("PUT", "/pemetaan-operasional", { akun: { penjualan: A.induk } })).status, 400);
  assert.equal((await api("PUT", "/pemetaan-operasional", { akun: { penjualan: A.nonaktif } })).status, 400);
});

test("rekening: cocok otomatis tampil sebagai otomatis_id; pemetaan eksplisit menang", async () => {
  let rek = (await api("GET", "/pemetaan-operasional")).body.data.rekening;
  const otomatis = rek.find((x) => x.id === REK.otomatis);
  assert.equal(otomatis.otomatis_id, A.bank);
  assert.equal(otomatis.akun_id, null);
  assert.equal(rek.find((x) => x.id === REK.eksplisit).otomatis_id, null);

  const r = await api("PUT", "/pemetaan-operasional", { rekening: { [REK.eksplisit]: A.bank2 } });
  assert.equal(r.status, 200);
  rek = (await api("GET", "/pemetaan-operasional")).body.data.rekening;
  assert.equal(rek.find((x) => x.id === REK.eksplisit).akun_id, A.bank2);
  const p = await muatPemetaan();
  assert.equal(p.rekening.get(REK.eksplisit), A.bank2);
  assert.ok(p.akunBank.some((a) => a.id === A.bank && a.bank_nama === "UJIBANK" && a.nomor_rekening_akhir === "5678"));

  // Rekening yang tidak dikenal dan akun selain Kas & Bank ditolak.
  assert.equal((await api("PUT", "/pemetaan-operasional", { rekening: { [crypto.randomUUID()]: A.bank } })).status, 400);
  assert.equal((await api("PUT", "/pemetaan-operasional", { rekening: { [REK.otomatis]: A.pendapatan } })).status, 400);

  // Rekening yang terlihat lagi tidak menghapus pasangan akunnya.
  await catatRekeningTerlihat(pool, new Map([[REK.eksplisit, { bank: "UJIBANK2", nomor_akhir: "0001" }]]));
  assert.equal((await muatPemetaan()).rekening.get(REK.eksplisit), A.bank2);
});

test("muatPemetaan: akun, info akun, lini bisnis, dan rekening utama", async () => {
  const p = await muatPemetaan();
  const { rows } = await kueri("select id from akun where kode = '110201'");
  assert.equal(p.akun.piutang, rows[0].id);
  assert.equal(p.akunInfo.get(rows[0].id).tipe, "piutang_usaha");
  assert.equal(p.akunInfo.get(A.induk).punya_anak, true);
  const { rows: dep } = await kueri("select id from departemen where nama = 'Maklon'");
  assert.equal(p.segmen.maklon, dep[0].id);
  const { rows: utama } = await kueri("select akun_rekening_utama_id as id from perusahaan");
  assert.equal(p.rekeningUtama, utama[0].id);
});

test("bukan administrator → 403", async () => {
  assert.equal((await api("GET", "/pemetaan-operasional", undefined, cookieStaf)).status, 403);
  assert.equal((await api("PUT", "/pemetaan-operasional", { akun: {} }, cookieStaf)).status, 403);
});
