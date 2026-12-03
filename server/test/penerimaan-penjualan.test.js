// Penjualan › Penerimaan Penjualan (permintaan Lutfi dan Finance 3 Des 2026): semua invoice dari /piutang
// Operasional (termasuk yang lunas), baca-saja. Memakai server tiruan Operasional.
import test, { after, before, describe } from "node:test";
import assert from "node:assert/strict";
import { kueri } from "../src/shared/db/pool.js";
import { buatPenggunaUji, jalankanAplikasi, masuk, panggil, pastikanSkemaUji, selesai } from "./bantu.js";
import { contohPiutang, contohPiutang105 as contoh105, mulaiTiruan } from "./operasional-tiruan.js";
import { susunPenerimaan } from "../src/features/penerimaan-penjualan/penerimaan-penjualan.service.js";

const ENV_ASLI = { url: process.env.OPERASIONAL_API_URL, kunci: process.env.OPERASIONAL_API_KEY };
let cadanganAsli;
let app, cookie, tiruan;

before(async () => {
  await pastikanSkemaUji();
  ({ rows: cadanganAsli } = await kueri("select kunci, isi, diambil_pada from operasional_cadangan where kunci = 'piutang'"));
  tiruan = await mulaiTiruan({ kunci: "kunci-uji" });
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
  await kueri("delete from operasional_cadangan where kunci = 'piutang'");
  for (const r of cadanganAsli) {
    await kueri("insert into operasional_cadangan (kunci, isi, diambil_pada) values ($1, $2, $3)", [r.kunci, r.isi, r.diambil_pada]);
  }
  await selesai();
});

const URL_CO1 = "https://boomboo-operations.vercel.app/pesanan-klien/co/aaaaaaaa-0000-4000-8000-000000000001?tab=co";

describe("susunPenerimaan — data lama (Operasional sebelum §105)", () => {
  test("semua invoice ikut (termasuk lunas), urut tanggal terbaru", () => {
    const r = susunPenerimaan(contohPiutang());
    assert.equal(r.diperbarui, "2026-11-25T03:00:00.000Z");
    assert.deepEqual(
      r.baris.map((b) => b.nomor_invoice),
      ["02-Boomboo-PO/XI/2026", "03/boomboo/XI/2026", "01/boomboo/X/2026", "01-Boomboo-PO/XI/2026"],
    );
  });

  test("isi satu baris: outstanding = sisa_rp, uang dalam teks rupiah, kolom §105 kosong", () => {
    const b = susunPenerimaan(contohPiutang()).baris.find((x) => x.nomor_invoice === "03/boomboo/XI/2026");
    assert.deepEqual(b, {
      kunci: "co-aaaaaaaa-0000-4000-8000-000000000001",
      jenis_dokumen: "co",
      nomor_invoice: "03/boomboo/XI/2026",
      nomor_dokumen: "03/boomboo/XI/2026",
      ada_invoice: true,
      invoice_lain: [],
      po_klien: [],
      brand: "Boomboo",
      pelanggan: { kode: "C-0001", nama: "PT Maju Rasa" },
      tanggal_invoice: "2026-11-02",
      jatuh_tempo: null,
      total: "1000000.00",
      retur: "0.00",
      dibayar: "400000.00",
      dikembalikan: "0.00",
      outstanding: "600000.00",
      harus_dikembalikan: "0.00",
      status: "sebagian",
      pembayaran: null,
      hardcopy_dikirim_at: null,
      belum_kirim: null,
      url_operasional: URL_CO1,
      url_terkait: [],
    });
  });

  test("invoice PO lama: nomor PO klien dari nomor_po_klien", () => {
    const b = susunPenerimaan(contohPiutang()).baris.find((x) => x.nomor_invoice === "01-Boomboo-PO/XI/2026");
    assert.deepEqual(b.po_klien, ["PO-KLIEN-77"]);
  });

  test("total = jumlah semua baris; Belum kirim kosong selama Operasional belum mengirim datanya", () => {
    const { total } = susunPenerimaan(contohPiutang());
    assert.deepEqual(total, {
      jumlah_invoice: 4,
      total: "4300000.00",
      retur: "150000.00",
      dibayar: "1200000.00",
      dikembalikan: "0.00",
      outstanding: "3100000.00",
      harus_dikembalikan: "150000.00",
      belum_kirim: null,
    });
  });

  test("pelanggan tanpa kode tetap punya nama; nama kosong jadi 'Tanpa nama'", () => {
    const d = contohPiutang();
    d.baris[3].customer = { id: null, kode: null, nama: "  ", telepon: null };
    const b = susunPenerimaan(d).baris.find((x) => x.nomor_invoice === "01/boomboo/X/2026");
    assert.deepEqual(b.pelanggan, { kode: null, nama: "Tanpa nama" });
  });

  test("isi yang tidak bisa dibaca → galat 502", () => {
    const d = contohPiutang();
    d.baris[0].sisa_rp = "abc";
    assert.throws(() => susunPenerimaan(d), (e) => e.status === 502);
  });
});

describe("susunPenerimaan — kolom §105", () => {
  test("invoice CO: nomor dan tanggal invoice pertama, invoice lain, jatuh tempo, rincian pembayaran", () => {
    const b = susunPenerimaan(contoh105()).baris.find((x) => x.nomor_dokumen === "03/boomboo/XI/2026");
    assert.equal(b.nomor_invoice, "01-Hangry/XI/2026");
    assert.equal(b.ada_invoice, true);
    assert.equal(b.tanggal_invoice, "2026-11-04");
    assert.equal(b.jatuh_tempo, "2026-11-11");
    assert.deepEqual(b.invoice_lain, [{ nomor: "02-Hangry/XI/2026", tanggal: "2026-11-06" }]);
    assert.equal(b.brand, "Hangry");
    assert.deepEqual(b.pembayaran, [
      { tanggal: "2026-11-10", jumlah: "300000.00", keterangan: "BCA nomor akhir 8811" },
      { tanggal: "2026-11-12", jumlah: "100000.00", keterangan: "Tunai" },
    ]);
    assert.equal(b.hardcopy_dikirim_at, null);
    assert.equal(b.belum_kirim, "1000000.00", "invoice kertas belum semua dikirim → seluruh nilai belum dikirim");
    assert.deepEqual(b.url_terkait, [{ label: "Confirmation Order", url: URL_CO1 }]);
  });

  test("invoice gabungan: semua PO klien, tautan non-https dibuang, invoice kertas sudah dikirim", () => {
    const b = susunPenerimaan(contoh105()).baris.find((x) => x.nomor_invoice === "01-Boomboo-PO/XI/2026");
    assert.deepEqual(b.po_klien, ["PO-KLIEN-77", "PO-KLIEN-78"]);
    assert.deepEqual(b.url_terkait.map((u) => u.label), ["PO PO-KLIEN-77"]);
    assert.equal(b.hardcopy_dikirim_at, "2026-10-28");
    assert.equal(b.belum_kirim, "0.00");
    assert.deepEqual(b.pembayaran, []);
  });

  test("CO yang belum punya invoice: tanggal CO dipakai, ditandai belum ada invoice", () => {
    const d = contoh105();
    Object.assign(d.baris[0], { tanggal_invoice: null, nomor_invoice: null, invoice: [], jatuh_tempo: null });
    const b = susunPenerimaan(d).baris.find((x) => x.nomor_dokumen === "03/boomboo/XI/2026");
    assert.equal(b.ada_invoice, false);
    assert.equal(b.nomor_invoice, "03/boomboo/XI/2026");
    assert.equal(b.tanggal_invoice, "2026-11-02");
  });

  test("pembayaran lama tanpa metode dan pindahan dari dokumen lain diberi keterangan", () => {
    const d = contoh105();
    d.baris[2].pembayaran = [
      { tanggal: "2026-11-20", jumlah_rp: 300000, metode: null, rekening: null },
      { tanggal: "2026-11-21", jumlah_rp: 200000, metode: "pindah_dokumen", rekening: null },
    ];
    const b = susunPenerimaan(d).baris.find((x) => x.nomor_invoice === "02-Boomboo-PO/XI/2026");
    assert.deepEqual(b.pembayaran.map((p) => p.keterangan), ["Pembayaran lama", "Pindahan dari dokumen lain"]);
  });

  test("invoice tanpa CO ikut tampil dan ikut total halaman", () => {
    const r = susunPenerimaan(contoh105());
    const b = r.baris.find((x) => x.jenis_dokumen === "invoice_tanpa_co");
    assert.equal(b.nomor_invoice, "05-Boomboo/XI/2026");
    assert.equal(r.baris[0], b, "tanggal invoice paling baru");
    assert.equal(b.belum_kirim, "200000.00");
    assert.deepEqual(b.pembayaran, [{ tanggal: "2026-11-21", jumlah: "200000.00", keterangan: "Mandiri nomor akhir 1234" }]);
    assert.equal(r.total.jumlah_invoice, 5);
    assert.equal(r.total.total, "4500000.00");
    // Belum kirim: CO 1.000.000 (invoice kedua belum dikirim) + invoice tanpa CO 200.000.
    assert.equal(r.total.belum_kirim, "1200000.00");
  });

  test("brand: kolom brand (§106) dipakai kalau ada; kalau tidak, brands; beberapa brand digabung", () => {
    const d = contoh105();
    d.baris[1].brand = "Hangry";
    d.baris[2].brands = ["Boomboo", "Hangry"];
    d.baris[3].brands = [];
    const r = susunPenerimaan(d);
    const brand = (nomor) => r.baris.find((x) => x.nomor_dokumen === nomor).brand;
    assert.equal(brand("01-Boomboo-PO/XI/2026"), "Hangry");
    assert.equal(brand("02-Boomboo-PO/XI/2026"), "Boomboo + Hangry");
    assert.equal(brand("01/boomboo/X/2026"), null);
  });

  test("kolom §105 yang rusak → galat 502", () => {
    for (const rusak of [
      (d) => (d.baris[0].pembayaran = [{ tanggal: "kemarin", jumlah_rp: 1, metode: "tunai", rekening: null }]),
      (d) => (d.baris[0].pembayaran = [{ tanggal: "2026-11-10", jumlah_rp: 1.5, metode: "tunai", rekening: null }]),
      (d) => (d.baris[0].pembayaran = "ada"),
      (d) => (d.baris[0].invoice = [{ nomor: "", tanggal: "2026-11-04" }]),
      (d) => (d.invoice_tanpa_co = "bukan daftar"),
    ]) {
      const d = contoh105();
      rusak(d);
      assert.throws(() => susunPenerimaan(d), (e) => e.status === 502, String(rusak));
    }
  });
});

describe("GET /penerimaan-penjualan", () => {
  test("mengembalikan susunan dari Operasional", async () => {
    tiruan.ubah({ isi: contohPiutang() });
    const r = await panggil(app.url, cookie, "GET", "/penerimaan-penjualan");
    assert.equal(r.status, 200);
    assert.equal(r.body.data.basi, false);
    assert.deepEqual(r.body.data.cek_gagal, []);
    assert.equal(r.body.data.baris.length, 4);
    assert.equal(r.body.data.total.outstanding, "3100000.00");
  });

  test("cek Operasional gagal → angka tidak dikirim", async () => {
    tiruan.ubah({ isi: contohPiutang({ cek: [{ nama: "setiap dokumen muncul satu kali", ok: false }] }) });
    const r = await panggil(app.url, cookie, "GET", "/penerimaan-penjualan");
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.data.cek_gagal, ["setiap dokumen muncul satu kali"]);
    assert.deepEqual(r.body.data.baris, []);
    assert.equal(r.body.data.total, null);
    tiruan.ubah({ isi: contohPiutang() });
  });

  test("tanpa hak Lihat → 403; dengan hak → 200", async () => {
    const { rows: g } = await kueri("insert into akses_grup (nama) values ('UJI Penerimaan Penjualan') returning id");
    await kueri("insert into akses_grup_hak (grup_id, menu_kode, lihat) values ($1, 'penerimaan_penjualan', true)", [g[0].id]);
    const tanpa = await masuk(app.url, await buatPenggunaUji({ peran: "staf" }));
    assert.equal((await panggil(app.url, tanpa, "GET", "/penerimaan-penjualan")).status, 403);
    const dengan = await masuk(app.url, await buatPenggunaUji({ peran: "staf", aksesGrupId: g[0].id }));
    assert.equal((await panggil(app.url, dengan, "GET", "/penerimaan-penjualan")).status, 200);
  });
});
