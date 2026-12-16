// Tahap D: pembacaan data pembelian Operasional dan susunan layar menu Pembelian (fungsi murni, tanpa database).
import { test } from "node:test";
import assert from "node:assert/strict";
import { bacaHutang, bacaPembelian } from "../src/features/pembelian/pembelian.baca.js";
import { susunBelumDitagih, susunHutangLayar, susunPembayaranRetur, susunPenerimaanLayar } from "../src/features/pembelian/pembelian.layar.js";
import { bacaRentang } from "../src/features/pembelian/pembelian.rentang.js";
import { contohHutang, contohPembelian, I, P, SUPPLIER } from "./pembelian-contoh.js";

test("bacaPembelian: rupiah jadi sen, jenis barang, status bayar, invoice gabungan", () => {
  const p = bacaPembelian(contohPembelian());
  assert.equal(p.penerimaan.length, 10);
  const p1 = p.penerimaan.find((x) => x.id === P.P1);
  assert.equal(p1.total, 110000000n);
  assert.deepEqual(p1.baris.map((b) => b.jenis), ["bahan_baku", "cleaning"]);
  assert.equal(p.penerimaan.find((x) => x.id === P.P4).dibayar_tunai_dari.metode, "tunai");
  const i2 = p.invoice.find((x) => x.id === I.I2);
  assert.deepEqual(i2.penerimaan_ids, [P.P2, P.P3]);
  assert.equal(i2.total_awal, 78000000n);
  assert.equal(p.invoice.find((x) => x.id === I.I3).tanggal_invoice, "2027-01-03");
  assert.equal(p.persediaan[0].per_jenis.bahan_baku, 300000000n);
  assert.equal(p.rekening.size, 1);
});

test("bacaPembelian: data Operasional lama (tanpa kolom T449 dan tanpa daftar pembelian) tetap terbaca", () => {
  assert.deepEqual(bacaPembelian({}).penerimaan, []);
  const d = contohPembelian();
  for (const x of d.penerimaan_barang) {
    delete x.status_bayar;
    delete x.dibayar_tunai_dari;
    for (const b of x.baris) delete b.jenis_barang;
  }
  for (const x of d.invoice_supplier) {
    delete x.tanggal_invoice;
    delete x.total_awal;
    delete x.penerimaan_ids;
  }
  const p = bacaPembelian(d);
  assert.equal(p.penerimaan.find((x) => x.id === P.P1).status_bayar, "ditagih");
  assert.equal(p.penerimaan.find((x) => x.id === P.P5).status_bayar, null);
  assert.equal(p.penerimaan.find((x) => x.id === P.P1).baris[1].jenis, "cleaning");
  assert.equal(p.invoice.find((x) => x.id === I.I3).tanggal_invoice, "2026-12-28");
});

test("bacaPembelian menolak isi yang tidak cocok kontrak", () => {
  const rusak = (ubah) => {
    const d = contohPembelian();
    ubah(d);
    assert.throws(() => bacaPembelian(d), (e) => e.status === 502 && e.code === "OPERASIONAL_TIDAK_DIKENALI");
  };
  rusak((d) => (d.penerimaan_barang[0].total = 1));
  rusak((d) => (d.penerimaan_barang[0].baris[0].jenis_barang = "lain"));
  rusak((d) => (d.invoice_supplier[0].rincian_selisih.ongkir = 1));
  rusak((d) => (d.koreksi_invoice_supplier[0].selisih = 1));
  rusak((d) => (d.retur_pembelian[0].total = 1));
  rusak((d) => (d.pembayaran_supplier[0].jumlah = -5));
  rusak((d) => (d.penerimaan_barang = "x"));
});

test("Faktur Pembelian / Umur Hutang: angka per supplier cocok dengan Operasional", () => {
  const h = bacaHutang(contohHutang());
  const l = susunHutangLayar(h);
  assert.equal(l.faktur.length, 4);
  assert.deepEqual(l.faktur.map((f) => f.nomor), ["INV-KJ-007", "INV-SS-001", "INV-SS-000", "INV-KJ-005"]);
  assert.equal(l.total.sisa, "1260000.00");
  assert.equal(l.total.umur.telat_31_60, "360000.00");
  assert.equal(l.total.umur.tanpa_jatuh_tempo, "900000.00");
  assert.equal(l.cocok_operasional, true);
  const kemasan = l.per_supplier.find((s) => s.supplier_id === SUPPLIER.kemasan.id);
  assert.equal(kemasan.sisa, "660000.00");
  assert.equal(kemasan.supplier, "S-0002 · Kemasan Jaya");

  const beda = contohHutang();
  beda.per_supplier[0].sisa_rp += 1;
  assert.equal(susunHutangLayar(bacaHutang(beda)).cocok_operasional, false);
});

test("bacaHutang menolak baris yang rumus sisanya tidak cocok", () => {
  const d = contohHutang();
  d.baris[1].sisa_rp = 1;
  assert.throws(() => bacaHutang(d), (e) => e.status === 502);
});

test("Penerimaan Barang: hanya rentang, yang dihapus ditandai dan tidak dijumlah", () => {
  const l = susunPenerimaanLayar(bacaPembelian(contohPembelian()), { dari: "2027-01-01", sampai: "2027-01-31" });
  assert.equal(l.baris.length, 7);
  assert.equal(l.baris.find((b) => b.id === P.P7).batal, true);
  assert.equal(l.total.jumlah, 6);
  assert.equal(l.total.nilai, "2620000.00");
  assert.equal(l.total.per_status.ditagih, "2020000.00");
  assert.equal(l.total.per_status.tunai, "200000.00");
  assert.equal(l.total.per_status.belum_ditagih, "400000.00");
  assert.equal(l.total.per_jenis.cleaning, "100000.00");
  assert.equal(l.baris.find((b) => b.id === P.P2).invoice_nomor, "INV-KJ-007");
  assert.equal(l.baris.find((b) => b.id === P.P4).dibayar_dari, "Kas (tunai)");
});

test("Barang Diterima Belum Ditagih: tanpa invoice, ditagih nanti, dikurangi retur", () => {
  const l = susunBelumDitagih(bacaPembelian(contohPembelian()), { hariIni: "2027-01-31" });
  assert.deepEqual(l.baris.map((b) => b.id), [P.P8, P.P5]);
  assert.equal(l.baris[1].retur, "40000.00");
  assert.equal(l.baris[1].nilai, "360000.00");
  assert.equal(l.baris[0].umur_hari, 42);
  assert.equal(l.total.nilai, "610000.00");
  assert.equal(l.per_supplier.length, 1);
});

test("Pembayaran & Retur Pembelian: total tanpa yang dibatalkan", () => {
  const l = susunPembayaranRetur(bacaPembelian(contohPembelian()), { dari: "2027-01-01", sampai: "2027-01-31" });
  assert.equal(l.pembayaran.length, 4);
  assert.equal(l.total.pembayaran, "1750000.00");
  assert.equal(l.total.retur, "100000.00");
  assert.equal(l.retur.find((r) => r.nomor.startsWith("01")).selisih, "5000.00");
  assert.equal(l.total.pengembalian, "10000.00");
  assert.equal(l.total.koreksi, "30000.00");
  assert.equal(l.pembayaran.find((b) => b.batal).jumlah, "100000.00");
});

test("bacaRentang: bawaan awal bulan, tolak rentang terbalik dan lebih dari setahun", () => {
  assert.deepEqual(bacaRentang({}, "2027-01-20"), { dari: "2027-01-01", sampai: "2027-01-20" });
  assert.throws(() => bacaRentang({ dari: "2027-02-01", sampai: "2027-01-01" }, "2027-03-01"), (e) => e.status === 400);
  assert.throws(() => bacaRentang({ dari: "2026-01-01", sampai: "2027-01-02" }, "2027-03-01"), (e) => e.status === 400);
  assert.throws(() => bacaRentang({ dari: "2027-13-01" }, "2027-03-01"), (e) => e.status === 400);
});
