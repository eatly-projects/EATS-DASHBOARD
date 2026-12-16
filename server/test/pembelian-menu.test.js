// Tahap D: menu Pembelian baca-saja lewat HTTP (server tiruan Operasional + database uji): Faktur Pembelian,
// Umur Hutang, Penerimaan Barang, Barang Diterima Belum Ditagih, Pembayaran & Retur, cek gagal, dan hak menu.
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { kueri } from "../src/shared/db/pool.js";
import { buatPenggunaUji, jalankanAplikasi, masuk, panggil, pastikanSkemaUji, selesai } from "./bantu.js";
import { contohKejadian, mulaiTiruan } from "./operasional-tiruan.js";
import { contohHutang, contohPembelian, P } from "./pembelian-contoh.js";

const ENV_ASLI = { url: process.env.OPERASIONAL_API_URL, kunci: process.env.OPERASIONAL_API_KEY };
let cadanganAsli;
let app, cookie, tiruan;

before(async () => {
  await pastikanSkemaUji();
  ({ rows: cadanganAsli } = await kueri("select kunci, isi, diambil_pada from operasional_cadangan where kunci = 'hutang'"));
  tiruan = await mulaiTiruan({ kunci: "kunci-uji", kejadian: { ...contohKejadian(), ...contohPembelian() }, hutang: contohHutang });
  process.env.OPERASIONAL_API_URL = tiruan.url;
  process.env.OPERASIONAL_API_KEY = "kunci-uji";
  app = await jalankanAplikasi();
  cookie = await masuk(app.url, await buatPenggunaUji({ peran: "admin" }));
});
after(async () => {
  await tiruan.tutup();
  await app.tutup();
  for (const [k, v] of [["OPERASIONAL_API_URL", ENV_ASLI.url], ["OPERASIONAL_API_KEY", ENV_ASLI.kunci]]) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  await kueri("delete from operasional_cadangan where kunci = 'hutang'");
  for (const r of cadanganAsli) {
    await kueri("insert into operasional_cadangan (kunci, isi, diambil_pada) values ($1, $2, $3)", [r.kunci, r.isi, r.diambil_pada]);
  }
  await selesai();
});

const api = (jalur) => panggil(app.url, cookie, "GET", jalur);

test("Faktur Pembelian dan Umur Hutang dari /hutang Operasional", async () => {
  for (const jalur of ["/pembelian/faktur", "/pembelian/umur-hutang"]) {
    const r = await api(jalur);
    assert.equal(r.status, 200, jalur);
    assert.equal(r.body.data.faktur.length, 4);
    assert.equal(r.body.data.total.sisa, "1260000.00");
    assert.equal(r.body.data.cocok_operasional, true);
    assert.deepEqual(r.body.data.cek_gagal, []);
  }
  assert.ok(tiruan.permintaan.some((p) => p.jalur === "/api/eaats/hutang"));
});

test("cek /hutang Operasional gagal: angka tidak dikirim", async () => {
  tiruan.ubah({ hutang: () => ({ ...contohHutang(), cek: [{ nama: "invoice unik", ok: false }] }) });
  try {
    const r = await api("/pembelian/faktur");
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.data.cek_gagal, ["invoice unik"]);
    assert.deepEqual(r.body.data.faktur, []);
  } finally {
    tiruan.ubah({ hutang: contohHutang });
  }
});

test("Penerimaan Barang dan Pembayaran & Retur memakai rentang tanggal", async () => {
  const t = await api("/pembelian/penerimaan-barang?dari=2027-01-01&sampai=2027-01-31");
  assert.equal(t.status, 200);
  assert.equal(t.body.data.total.nilai, "2620000.00");
  assert.equal(t.body.data.baris.length, 7);
  const q = tiruan.permintaan.at(-1).query;
  assert.equal(q.dari, "2027-01-01");
  assert.equal(q.sampai, "2027-01-31");

  const b = await api("/pembelian/pembayaran-retur?dari=2027-01-01&sampai=2027-01-31");
  assert.equal(b.status, 200);
  assert.equal(b.body.data.total.pembayaran, "1750000.00");
  assert.equal(b.body.data.total.retur, "100000.00");

  assert.equal((await api("/pembelian/penerimaan-barang?dari=2027-02-01&sampai=2027-01-01")).status, 400);
});

test("Barang Diterima Belum Ditagih: 366 hari terakhir", async () => {
  const r = await api("/pembelian/belum-ditagih");
  assert.equal(r.status, 200);
  for (const b of r.body.data.baris) assert.ok([P.P5, P.P8].includes(b.id));
});

test("Cek Pembelian sebelum buku dimulai: hanya keterangan", async () => {
  const r = await api("/pembelian/cek?per=2026-11-30");
  assert.equal(r.status, 200);
  assert.ok(["belum_mulai", "belum_aktif"].includes(r.body.data.keadaan), r.body.data.keadaan);
  assert.equal((await api("/pembelian/cek?per=2099-01-01")).status, 400);
});

test("Saldo Awal Pembelian lewat HTTP: sebelum 31 Desember 2026 angkanya sementara", async () => {
  const r = await api("/pembelian/saldo-awal");
  assert.equal(r.status, 200);
  if (r.body.data.keadaan === "belum_aktif") return; // migrasi 009 belum dipasang
  assert.equal(r.body.data.tanggal_saldo_awal, "2026-12-31");
  assert.equal(r.body.data.sementara, r.body.data.hari_ini < "2026-12-31");
});

test("hak menu: Operator tanpa hak 403, dengan hak Lihat 200", async () => {
  const { rows: g } = await kueri("insert into akses_grup (nama) values ('UJI Pembelian') returning id");
  await kueri("insert into akses_grup_hak (grup_id, menu_kode, lihat) values ($1, 'umur_hutang', true)", [g[0].id]);
  const tanpa = await masuk(app.url, await buatPenggunaUji({ peran: "staf" }));
  assert.equal((await panggil(app.url, tanpa, "GET", "/pembelian/umur-hutang")).status, 403);
  const dengan = await masuk(app.url, await buatPenggunaUji({ peran: "staf", aksesGrupId: g[0].id }));
  assert.equal((await panggil(app.url, dengan, "GET", "/pembelian/umur-hutang")).status, 200);
  assert.equal((await panggil(app.url, dengan, "GET", "/pembelian/faktur")).status, 403);
});
