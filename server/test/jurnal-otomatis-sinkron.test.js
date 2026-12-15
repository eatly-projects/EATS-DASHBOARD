// Sinkron jurnal otomatis ke Buku Besar (spec §5.3; rencana Tahap 4 Task 5). Memakai tiruan Operasional.
// Tes ini memiliki SEMUA jurnal tipe operasional di finance_uji: menolak jalan kalau sebelum mulai sudah
// ada, dan menghapusnya di akhir. Sinkron, pemberitahuan, dan rekening buatan tes juga dihapus.
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { kueri } from "../src/shared/db/pool.js";
import { potongRentang, sinkronkan } from "../src/features/jurnal-otomatis/sinkron.service.js";
import { catatRekeningTerlihat } from "../src/features/jurnal-otomatis/pemetaan.service.js";
import { buatPenggunaUji, jalankanAplikasi, masuk, panggil, pastikanSkemaUji, selesai } from "./bantu.js";
import { contohKejadian, CUSTOMER, ID, mulaiTiruan, REKENING_BCA } from "./operasional-tiruan.js";

const ENV_ASLI = { url: process.env.OPERASIONAL_API_URL, kunci: process.env.OPERASIONAL_API_KEY, cron: process.env.CRON_SECRET };
let tiruan, app, admin, cookieAdmin, cookieStaf, asli, sinkronSebelum, pemberitahuanSebelum;
let pelaku;

before(async () => {
  await pastikanSkemaUji();
  const { rows } = await kueri("select count(*)::int as n from jurnal where tipe = 'operasional'");
  if (rows[0].n > 0) throw new Error("finance_uji sudah berisi jurnal otomatis. Hapus dulu (delete from jurnal where tipe = 'operasional') sebelum tes ini.");
  ({ rows: [asli] } = await kueri("select to_char(mulai_periode, 'YYYY-MM-DD') as mulai, kunci_sampai from perusahaan"));
  assert.equal(asli.mulai, "2027-01-01", "tes ini mengira buku dimulai 1 Januari 2027");
  asli.pemetaan = (await kueri("select kunci, akun_id, departemen_id from pemetaan_operasional")).rows;
  sinkronSebelum = (await kueri("select coalesce(max(id), 0)::bigint as n from sinkron_operasional")).rows[0].n;
  pemberitahuanSebelum = (await kueri("select coalesce(max(id), 0)::bigint as n from pemberitahuan_operasional")).rows[0].n;
  await kueri("update perusahaan set kunci_sampai = null");
  // Akun 110102 Bank di finance_uji tidak punya 4 digit terakhir, jadi rekening tiruan dipasangkan langsung.
  await catatRekeningTerlihat({ query: (...a) => kueri(...a) }, new Map([[REKENING_BCA.id, { bank: "BCA", nomor_akhir: "1234" }]]));
  await kueri("update rekening_operasional set akun_id = (select id from akun where kode = '110102') where id = $1", [REKENING_BCA.id]);

  tiruan = await mulaiTiruan();
  arahkan(tiruan.url);
  admin = await buatPenggunaUji({ peran: "admin" });
  pelaku = { pengguna: { id: admin.id, nama: admin.nama, email: admin.email }, ip: "127.0.0.1" };
  app = await jalankanAplikasi();
  cookieAdmin = await masuk(app.url, admin);
  cookieStaf = await masuk(app.url, await buatPenggunaUji({ peran: "staf" }));
});

after(async () => {
  await kueri("delete from pemberitahuan_operasional where id > $1", [pemberitahuanSebelum]);
  await kueri("delete from jurnal where tipe = 'operasional'");
  await kueri("delete from sinkron_operasional where id > $1", [sinkronSebelum]);
  await kueri("delete from rekening_operasional where id = $1", [REKENING_BCA.id]);
  await kueri("update perusahaan set kunci_sampai = $1", [asli.kunci_sampai]);
  for (const p of asli.pemetaan) {
    await kueri("update pemetaan_operasional set akun_id = $2, departemen_id = $3 where kunci = $1", [p.kunci, p.akun_id, p.departemen_id]);
  }
  for (const [k, v] of [["OPERASIONAL_API_URL", ENV_ASLI.url], ["OPERASIONAL_API_KEY", ENV_ASLI.kunci], ["CRON_SECRET", ENV_ASLI.cron]]) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  await tiruan.tutup();
  await app.tutup();
  await selesai();
});

function arahkan(url) {
  process.env.OPERASIONAL_API_URL = url;
  process.env.OPERASIONAL_API_KEY = "kunci-uji";
}
const jalan = (hariIni = "2027-02-28") => sinkronkan({ cara: "tombol", pelaku, hariIni });
const pakaiData = (opsi) => tiruan.ubah({ kejadian: contohKejadian(opsi) });

async function jurnalTersimpan() {
  const { rows } = await kueri(
    `select j.id, j.kejadian_jenis, j.kejadian_id, to_char(j.tanggal, 'YYYY-MM-DD') as tanggal,
            sum(b.debit)::text as debit, sum(b.kredit)::text as kredit
       from jurnal j join jurnal_baris b on b.jurnal_id = j.id
      where j.tipe = 'operasional' group by j.id order by j.tanggal, j.id`,
  );
  return rows;
}
const idBulan = (daftar, bulan) => daftar.filter((j) => j.tanggal.startsWith(bulan)).map((j) => j.id).sort();

test("potongRentang 2027-01-01 sampai 2028-03-01 menjadi dua potongan", () => {
  assert.deepEqual(potongRentang("2027-01-01", "2028-03-01"), [
    { dari: "2027-01-01", sampai: "2028-01-01" },
    { dari: "2028-01-02", sampai: "2028-03-01" },
  ]);
  assert.deepEqual(potongRentang("2027-01-01", "2027-02-28"), [{ dari: "2027-01-01", sampai: "2027-02-28" }]);
});

test("sebelum buku dimulai: belum_mulai tanpa memanggil Operasional", async () => {
  const sebelum = tiruan.permintaan.length;
  const r = await jalan("2026-12-15");
  assert.equal(r.hasil, "belum_mulai");
  assert.equal(r.pesan, "Buku EATS dimulai 1 Januari 2027. Sebelum itu sinkron belum membukukan apa pun.");
  assert.equal(tiruan.permintaan.length, sebelum);
});

test("sinkron pertama menulis Januari dan Februari 2027; semua jurnal seimbang; Penjualan Januari 3.250.000", async () => {
  pakaiData();
  const r = await jalan();
  assert.equal(r.hasil, "berhasil", r.pesan);
  assert.deepEqual(r.bulan_ditulis, ["2027-01", "2027-02"]);
  assert.deepEqual(tiruan.permintaan.at(-1), { jalur: "/api/eaats/kejadian", query: { dari: "2027-01-01", sampai: "2027-02-28" } });
  const j = await jurnalTersimpan();
  assert.equal(j.length, 12); // 11 kejadian piutang + 1 pembayaran invoice tanpa CO
  for (const x of j) assert.equal(x.debit, x.kredit);
  const { rows } = await kueri(
    `select sum(b.kredit - b.debit)::text as n from jurnal_baris b join jurnal j on j.id = b.jurnal_id join akun a on a.id = b.akun_id
      where j.tipe = 'operasional' and a.kode = '400001' and j.tanggal between '2027-01-01' and '2027-01-31'`,
  );
  assert.equal(rows[0].n, "3250000.00"); // CO 1.000.000 + invoice PO 2.000.000 + invoice tanpa CO 250.000
  assert.deepEqual(r.peringatan, []);
});

test("sinkron kedua dengan data sama tidak menulis apa pun", async () => {
  pakaiData();
  const sebelum = (await jurnalTersimpan()).map((x) => x.id);
  const r = await jalan();
  assert.equal(r.hasil, "berhasil");
  assert.deepEqual(r.bulan_ditulis, []);
  assert.equal(r.pesan, "Tidak ada yang berubah.");
  assert.deepEqual((await jurnalTersimpan()).map((x) => x.id), sebelum);
});

test("pembayaran Februari dihapus di Operasional → hanya Februari ditulis ulang, Log Aktivitas mencatat sebelum dan sesudah", async () => {
  pakaiData();
  await jalan();
  const januari = idBulan(await jurnalTersimpan(), "2027-01");
  pakaiData({ ubah: (k) => (k.pembayaran = k.pembayaran.filter((p) => p.id !== ID.bayarTunaiD2)) });
  const r = await jalan();
  assert.deepEqual(r.bulan_ditulis, ["2027-02"]);
  assert.deepEqual(idBulan(await jurnalTersimpan(), "2027-01"), januari);
  const { rows } = await kueri(
    `select sebelum, sesudah from log_aktivitas where menu_kode = 'jurnal_otomatis' and referensi = 'Jurnal otomatis Februari 2027'
      order by id desc limit 1`,
  );
  assert.equal(rows[0].sebelum.Bulan, "Februari 2027");
  assert.equal(rows[0].sebelum["Pembayaran 01-Boomboo-PO/I/2027"], "Rp 700.000");
  assert.equal(rows[0].sesudah["Pembayaran 01-Boomboo-PO/I/2027"], "—");
});

test("pindah tanggal: pembayaran Januari dipindah ke Februari → kedua bulan ditulis ulang, jumlah jurnal tetap", async () => {
  pakaiData();
  await jalan();
  const jumlah = (await jurnalTersimpan()).length;
  pakaiData({ ubah: (k) => (k.pembayaran.find((p) => p.id === ID.bayarD1).tanggal = "2027-02-02") });
  const r = await jalan();
  assert.deepEqual(r.bulan_ditulis, ["2027-01", "2027-02"]);
  const j = await jurnalTersimpan();
  assert.equal(j.length, jumlah);
  assert.equal(j.filter((x) => x.kejadian_id === ID.bayarD1).length, 1);
  assert.equal(j.find((x) => x.kejadian_id === ID.bayarD1).tanggal, "2027-02-02");
});

test("pemetaan berubah: akun Ongkir diganti → Januari ditulis ulang walau data Operasional sama", async () => {
  pakaiData();
  await jalan();
  const { rows: ongkir } = await kueri("select akun_id from pemetaan_operasional where kunci = 'ongkir'");
  try {
    await kueri("update pemetaan_operasional set akun_id = (select id from akun where kode = '400002') where kunci = 'ongkir'");
    const r = await jalan();
    assert.deepEqual(r.bulan_ditulis, ["2027-01"]);
  } finally {
    await kueri("update pemetaan_operasional set akun_id = $1 where kunci = 'ongkir'", [ongkir[0].akun_id]);
  }
  assert.deepEqual((await jalan()).bulan_ditulis, ["2027-01"]);
});

test("bulan terkunci tetap ditulis ulang dan memunculkan pemberitahuan; bulan terbuka tidak", async () => {
  pakaiData();
  await jalan();
  const hitung = async () => (await kueri("select count(*)::int as n from pemberitahuan_operasional where id > $1", [pemberitahuanSebelum])).rows[0].n;
  const awal = await hitung();
  await kueri("update perusahaan set kunci_sampai = '2027-01-31'");
  try {
    pakaiData({ ubah: (k) => (k.retur = k.retur.filter((x) => x.id !== ID.returD1)) });
    const r = await jalan();
    assert.deepEqual(r.bulan_ditulis, ["2027-01"]);
    assert.equal(await hitung(), awal + 1);
    const { rows } = await kueri("select to_char(bulan, 'YYYY-MM-DD') as bulan, ringkasan from pemberitahuan_operasional order by id desc limit 1");
    assert.equal(rows[0].bulan, "2027-01-01");
    const retur = rows[0].ringkasan.find((x) => x.label === "Retur NR-03/I/2027");
    assert.deepEqual({ sebelum: retur.sebelum, sesudah: retur.sesudah }, { sebelum: "Rp 100.000", sesudah: "—" });

    pakaiData({ ubah: (k) => (k.retur = k.retur.filter((x) => x.id !== ID.returD1 && x.id !== ID.returD2)) });
    const feb = await jalan();
    assert.deepEqual(feb.bulan_ditulis, ["2027-02"]);
    assert.equal(await hitung(), awal + 1);
  } finally {
    await kueri("update perusahaan set kunci_sampai = null");
  }
});

test("nama customer berubah di bulan terkunci → ditulis ulang tanpa pemberitahuan", async () => {
  pakaiData();
  await jalan();
  const hitung = async () => (await kueri("select count(*)::int as n from pemberitahuan_operasional where id > $1", [pemberitahuanSebelum])).rows[0].n;
  const awal = await hitung();
  await kueri("update perusahaan set kunci_sampai = '2027-01-31'");
  try {
    pakaiData({
      ubah: (k) => {
        for (const daftar of ["tagihan", "retur", "pembayaran", "pengembalian"]) {
          for (const x of k[daftar]) if (x.customer.id === CUSTOMER.c1.id) x.customer = { ...x.customer, nama: "PT Maju Rasa Sejahtera" };
        }
      },
    });
    const r = await jalan();
    assert.equal(r.hasil, "berhasil", r.pesan);
    assert.ok(r.bulan_ditulis.includes("2027-01"));
    assert.equal(await hitung(), awal);
    const { rows } = await kueri("select keterangan from jurnal where tipe = 'operasional' and kejadian_id = $1", [ID.bayarD1]);
    assert.equal(rows[0].keterangan, "Pembayaran 01/boomboo/I/2027 dari PT Maju Rasa Sejahtera");
    const { rows: log } = await kueri(
      `select sesudah from log_aktivitas where menu_kode = 'jurnal_otomatis' and referensi = 'Jurnal otomatis Januari 2027' order by id desc limit 1`,
    );
    assert.equal(log[0].sesudah.Perubahan, "Hanya keterangan atau tautan dokumen; angkanya tetap.");
  } finally {
    await kueri("update perusahaan set kunci_sampai = null");
  }
});

test("retur bernilai nol tidak menghentikan sinkron", async () => {
  pakaiData({ ubah: (k) => k.retur.push({ ...k.retur.find((r) => r.id === ID.returD2), id: "ff000000-0000-4000-8000-000000000099", nomor: "NR-09/II/2027", nilai: 0 }) });
  const r = await jalan();
  assert.equal(r.hasil, "berhasil", r.pesan);
});

test("cek Operasional gagal → gagal, jurnal lama tetap", async () => {
  pakaiData();
  await jalan();
  const sebelum = (await jurnalTersimpan()).map((x) => x.id);
  pakaiData({ ubah: (k) => k.pembayaran.pop(), cek: [{ nama: "pindah dokumen", ok: false }] });
  const r = await jalan();
  assert.equal(r.hasil, "gagal");
  assert.equal(r.pesan, "Cek dari Operasional tidak lolos: pindah dokumen. Laporkan ke Lutfi.");
  assert.deepEqual((await jurnalTersimpan()).map((x) => x.id), sebelum);
});

test("rekening tak terpasang → gagal dengan masalah, jurnal lama tetap", async () => {
  pakaiData();
  await jalan();
  const sebelum = (await jurnalTersimpan()).map((x) => x.id);
  await kueri("update rekening_operasional set akun_id = null where id = $1", [REKENING_BCA.id]);
  try {
    pakaiData({ ubah: (k) => k.pembayaran.pop() });
    const r = await jalan();
    assert.equal(r.hasil, "gagal");
    assert.match(r.masalah[0], /^Rekening BCA nomor akhir 1234 dari Operasional belum dipasangkan/);
    assert.deepEqual((await jurnalTersimpan()).map((x) => x.id), sebelum);
  } finally {
    await kueri("update rekening_operasional set akun_id = (select id from akun where kode = '110102') where id = $1", [REKENING_BCA.id]);
  }
});

test("Operasional tidak terhubung → gagal, jurnal lama tetap", async () => {
  const sebelum = (await jurnalTersimpan()).map((x) => x.id);
  const mati = await mulaiTiruan();
  await mati.tutup();
  arahkan(mati.url);
  try {
    const r = await jalan();
    assert.equal(r.hasil, "gagal");
    assert.match(r.pesan, /tidak bisa dihubungi/);
    assert.deepEqual((await jurnalTersimpan()).map((x) => x.id), sebelum);
  } finally {
    arahkan(tiruan.url);
  }
});

test("sinkron berjalan → 409; sinkron macet lebih dari 15 menit diambil alih", async () => {
  const { rows } = await kueri("insert into sinkron_operasional (cara, oleh_nama, hasil) values ('malam', 'UJI macet', 'berjalan') returning id");
  await assert.rejects(() => jalan(), (e) => e.status === 409 && e.code === "SINKRON_BERJALAN");
  await kueri("update sinkron_operasional set mulai_at = now() - interval '20 minutes' where id = $1", [rows[0].id]);
  pakaiData();
  const r = await jalan();
  assert.equal(r.hasil, "berhasil");
  const { rows: lama } = await kueri("select hasil, pesan from sinkron_operasional where id = $1", [rows[0].id]);
  assert.deepEqual(lama[0], { hasil: "gagal", pesan: "Terhenti sebelum selesai." });
});

test("HTTP: sinkron butuh hak ubah; status, daftar, dan rincian jurnal", async () => {
  assert.equal((await panggil(app.url, cookieStaf, "POST", "/jurnal-otomatis/sinkron")).status, 403);
  assert.equal((await panggil(app.url, cookieStaf, "GET", "/jurnal-otomatis/status")).status, 403);
  // Tanggal sungguhan sekarang 2026: sinkron lewat tombol belum membukukan apa pun.
  const s = await panggil(app.url, cookieAdmin, "POST", "/jurnal-otomatis/sinkron");
  assert.equal(s.status, 200);
  assert.ok(["belum_mulai", "berhasil"].includes(s.body.data.hasil));
  const st = await panggil(app.url, cookieAdmin, "GET", "/jurnal-otomatis/status");
  assert.equal(st.body.data.mulai_periode, "2027-01-01");
  assert.equal(st.body.data.terakhir.id, s.body.data.id);

  const daftar = await panggil(app.url, cookieAdmin, "GET", "/jurnal-otomatis/jurnal?bulan=2027-01");
  assert.equal(daftar.status, 200);
  assert.ok(daftar.body.data.baris.length > 0);
  assert.ok(daftar.body.data.baris.every((x) => x.tanggal.startsWith("2027-01")));
  const satu = daftar.body.data.baris.find((x) => x.jenis === "tagihan" && x.nomor === "01/boomboo/I/2027");
  assert.ok(satu, "tagihan CO 01 tidak ada di daftar Januari");
  const rinci = await panggil(app.url, cookieAdmin, "GET", `/jurnal-otomatis/jurnal/${satu.id}`);
  assert.equal(rinci.status, 200);
  assert.equal(rinci.body.data.baris[0].akun_kode, "110201");
  assert.equal(rinci.body.data.baris[0].departemen_nama, "Maklon");
  assert.equal((await panggil(app.url, cookieAdmin, "GET", "/jurnal-otomatis/jurnal?bulan=2027-13")).status, 400);
});

test("HTTP: jurnal otomatis tidak bisa dihapus lewat Jurnal Umum", async () => {
  const [satu] = await jurnalTersimpan();
  assert.equal((await panggil(app.url, cookieAdmin, "DELETE", `/jurnal-umum/${satu.id}`)).status, 404);
  assert.ok((await jurnalTersimpan()).some((x) => x.id === satu.id));
});

test("HTTP: sinkron malam memakai CRON_SECRET", async () => {
  delete process.env.CRON_SECRET;
  assert.equal((await panggil(app.url, null, "GET", "/jurnal-otomatis/malam")).status, 503);
  process.env.CRON_SECRET = "rahasia-malam-uji";
  const salah = await fetch(`${app.url}/api/jurnal-otomatis/malam`, { headers: { authorization: "Bearer salah" } });
  assert.equal(salah.status, 403);
  const benar = await fetch(`${app.url}/api/jurnal-otomatis/malam`, { headers: { authorization: "Bearer rahasia-malam-uji" } });
  assert.equal(benar.status, 200);
  const isi = await benar.json();
  const { rows } = await kueri("select cara, oleh_nama from sinkron_operasional where id = $1", [isi.data.id]);
  assert.deepEqual(rows[0], { cara: "malam", oleh_nama: "Sinkron otomatis setiap malam" });
});

test("HTTP: pemberitahuan ditandai dibaca → jumlah 0", async () => {
  const daftar = await panggil(app.url, cookieAdmin, "GET", "/jurnal-otomatis/pemberitahuan");
  assert.equal(daftar.status, 200);
  assert.ok(daftar.body.data.jumlah >= 1);
  assert.equal(daftar.body.data.belum_dibaca[0].bulan_nama, "Januari 2027");
  assert.equal((await panggil(app.url, cookieStaf, "POST", `/jurnal-otomatis/pemberitahuan/${daftar.body.data.belum_dibaca[0].id}/dibaca`)).status, 403);
  for (const p of daftar.body.data.belum_dibaca) {
    assert.equal((await panggil(app.url, cookieAdmin, "POST", `/jurnal-otomatis/pemberitahuan/${p.id}/dibaca`)).status, 200);
  }
  assert.equal((await panggil(app.url, cookieAdmin, "GET", "/jurnal-otomatis/pemberitahuan")).body.data.jumlah, 0);
  const { rows } = await kueri("select dibaca_oleh_nama from pemberitahuan_operasional where id = $1", [daftar.body.data.belum_dibaca[0].id]);
  assert.equal(rows[0].dibaca_oleh_nama, admin.nama);
});
