// Menu yang disembunyikan sementara (permintaan Lutfi 3 Des 2026): hanya Pengaturan (khusus Administrator)
// dan Penjualan › Penerimaan Penjualan yang tampil. Kode dan data menu lain tetap ada.
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { kueri } from "../src/shared/db/pool.js";
import { muatHak, susunNavigasi } from "../src/shared/akses/hak.js";
import { MENU_TERSEMBUNYI, menuMatriks, semuaMenu } from "../src/shared/akses/menu.js";
import { rapikanHak } from "../src/features/akses-grup/akses-grup.service.js";
import { buatPenggunaUji, jalankanAplikasi, masuk, panggil, selesai } from "./bantu.js";

let app, cookieAdmin;
before(async () => {
  app = await jalankanAplikasi();
  cookieAdmin = await masuk(app.url, await buatPenggunaUji({ peran: "admin" }));
});
after(async () => {
  await app.tutup();
  await selesai();
});

const api = (method, jalur, body) => panggil(app.url, cookieAdmin, method, jalur, body);

// Jurnal Otomatis ikut tampil (rencana tahap 4: pratinjau November–Desember 2026 untuk uji coba Desember).
const TAMPIL_PENJUALAN = ["penerimaan_penjualan", "jurnal_otomatis"];
// Modul Pembelian tampil seluruhnya (perintah Lutfi 16 Des 2026, rancangan "Pembelian di EATS").
const TAMPIL_PEMBELIAN = semuaMenu()
  .filter((m) => m.modul.kode === "pembelian")
  .map((m) => m.kode);

test("yang tampil hanya Pengaturan, Penerimaan Penjualan, Jurnal Otomatis, dan Pembelian; semua menu lain tersembunyi", () => {
  const tampil = semuaMenu().filter((m) => !MENU_TERSEMBUNYI.has(m.kode));
  assert.ok(tampil.every((m) => m.modul.kode === "pengaturan" || m.modul.kode === "pembelian" || TAMPIL_PENJUALAN.includes(m.kode)));
  assert.ok(TAMPIL_PEMBELIAN.includes("faktur_pembelian"));
  assert.ok(TAMPIL_PEMBELIAN.every((k) => !MENU_TERSEMBUNYI.has(k)));
  assert.ok(tampil.some((m) => m.kode === "penerimaan_penjualan"));
  assert.ok(tampil.some((m) => m.kode === "pemetaan_operasional"));
  assert.ok(MENU_TERSEMBUNYI.has("ringkasan_laba_rugi"));
  assert.ok(MENU_TERSEMBUNYI.has("umur_piutang"));
  for (const kode of MENU_TERSEMBUNYI) assert.ok(semuaMenu().some((m) => m.kode === kode), `kode ${kode} tidak ada di daftar menu`);
});

test("navigasi Administrator: Pengaturan + Penjualan › Penerimaan Penjualan, beranda Penerimaan Penjualan", async () => {
  const r = await api("GET", "/navigasi");
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.data.modul.map((m) => m.kode), ["pengaturan", "penjualan", "pembelian"]);
  assert.deepEqual(r.body.data.modul.find((m) => m.kode === "pembelian").menu.map((m) => m.kode), TAMPIL_PEMBELIAN);
  const penjualan = r.body.data.modul.find((m) => m.kode === "penjualan");
  assert.deepEqual(penjualan.menu.map((m) => m.kode), TAMPIL_PENJUALAN);
  assert.equal(penjualan.menu[0].path, "/penjualan/penerimaan-penjualan");
  assert.equal(r.body.data.beranda, "/penjualan/penerimaan-penjualan");
});

test("beranda: Ringkasan kalau tampil, lalu Penerimaan Penjualan, lalu menu pertama, atau null", async () => {
  const hak = await muatHak({ peran: "admin", akses_grup_id: null });
  assert.equal(susunNavigasi(hak, { tersembunyi: new Set() }).beranda, "/");
  assert.equal(susunNavigasi(hak).beranda, "/penjualan/penerimaan-penjualan");
  const hanyaLog = { log_aktivitas: { lihat: true, buat: false, ubah: false, hapus: false } };
  assert.equal(susunNavigasi(hanyaLog, { tersembunyi: new Set() }).beranda, "/perusahaan/log-aktivitas");
  assert.equal(susunNavigasi(hanyaLog).beranda, null);
});

test("matriks Akses Grup tidak memuat menu tersembunyi", async () => {
  const kode = menuMatriks().flatMap((m) => m.menu.map((x) => x.kode));
  assert.deepEqual(kode, [...TAMPIL_PENJUALAN, ...TAMPIL_PEMBELIAN]);
  const r = await api("GET", "/akses-grup/menu");
  assert.deepEqual(r.body.data.map((m) => m.kode), ["penjualan", "pembelian"]);
});

test("rapikanHak menolak menu tersembunyi, dan tetap menyalakan Lihat untuk menu yang tampil", () => {
  assert.throws(() => rapikanHak({ log_aktivitas: { lihat: true } }), /Log Aktivitas sedang disembunyikan/);
  assert.deepEqual(rapikanHak({ unggah_laporan: { buat: true } }, new Set()).unggah_laporan, { lihat: true, buat: true, ubah: false, hapus: false });
});

test("menyimpan akses grup tidak menghapus hak menu tersembunyi yang sudah ada", async () => {
  const dibuat = await api("POST", "/akses-grup", { nama: "UJI Sembunyi", keterangan: "", anggota: [], hak: {} });
  assert.equal(dibuat.status, 201);
  const id = dibuat.body.data.id;
  await kueri("insert into akses_grup_hak (grup_id, menu_kode, lihat) values ($1, 'log_aktivitas', true)", [id]);

  const dibaca = await api("GET", `/akses-grup/${id}`);
  assert.deepEqual(dibaca.body.data.hak, {}, "hak menu tersembunyi tidak dikirim ke browser");

  const diubah = await api("PUT", `/akses-grup/${id}`, {
    nama: "UJI Sembunyi",
    keterangan: "",
    anggota: [],
    hak: { ...dibaca.body.data.hak, penerimaan_penjualan: { lihat: true } },
  });
  assert.equal(diubah.status, 200);
  assert.deepEqual(Object.keys(diubah.body.data.hak), ["penerimaan_penjualan"]);
  const { rows } = await kueri("select menu_kode from akses_grup_hak where grup_id = $1 order by menu_kode", [id]);
  assert.deepEqual(rows.map((r) => r.menu_kode), ["log_aktivitas", "penerimaan_penjualan"]);

  const dihapus = await api("PUT", `/akses-grup/${id}`, { nama: "UJI Sembunyi", keterangan: "", anggota: [], hak: {} });
  assert.equal(dihapus.status, 200);
  const { rows: sisa } = await kueri("select menu_kode from akses_grup_hak where grup_id = $1", [id]);
  assert.deepEqual(sisa.map((r) => r.menu_kode), ["log_aktivitas"]);
  await api("DELETE", `/akses-grup/${id}`);
});
