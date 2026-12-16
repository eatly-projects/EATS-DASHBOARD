// Tahap E: jurnal otomatis pembelian dan cek silangnya (fungsi murni, tanpa database).
// Akun ditulis dengan kodenya langsung sebagai id supaya mudah dibaca. Angka dihitung tangan dari
// pembelian-contoh.js dengan buku mulai 1 Januari 2027.
import { test } from "node:test";
import assert from "node:assert/strict";
import { bacaPembelian } from "../src/features/pembelian/pembelian.baca.js";
import { cekPembelian, susunJurnalPembelian } from "../src/features/pembelian/pembelian.susun.js";
import { hitungPembelian } from "../src/features/pembelian/pembelian.jurnal.js";
import { buatPemakai, KUNCI_PEMBELIAN } from "../src/features/jurnal-otomatis/susun.js";
import { gabungPotongan } from "../src/features/jurnal-otomatis/kejadian.baca.js";
import { REKENING_BCA } from "./operasional-tiruan.js";
import { B, contohPembelian, I, K1, KX1, P, R } from "./pembelian-contoh.js";

const AKUN = {
  piutang: "110201",
  penjualan: "400001",
  diskon: "400004",
  ongkir: "400005",
  lainnya: "700002",
  retur: "400003",
  kas_tunai: "110101",
  persediaan_bahan_baku: "110402",
  persediaan_packaging: "110403",
  beban_kebersihan: "600017",
  hutang_belum_ditagih: "210203",
  utang_usaha: "210101",
  ongkir_pembelian: "600011",
  diskon_pembelian: "500002",
  lainnya_pembelian: "600016",
  hpp: "500001",
};

function pemetaan(ubah = {}) {
  const akun = { ...AKUN, ...ubah };
  return {
    adaKunci: new Set(Object.keys(akun)),
    akun,
    akunInfo: new Map(),
    segmen: {},
    rekeningUtama: "110102",
    rekening: new Map([[REKENING_BCA.id, "110102"]]),
    akunBank: [],
  };
}
const MULAI = "2027-01-01";
const rp = (n) => BigInt(n) * 100n;

function susun(data = contohPembelian(), peta = pemetaan()) {
  const masalah = new Set();
  const p = bacaPembelian(data);
  const h = susunJurnalPembelian(p, { mulaiBuku: MULAI, pemakai: buatPemakai(peta, masalah) });
  return { ...h, p, masalah: [...masalah] };
}
/** Baris jurnal ringkas: "D 110402 1000000" / "K 210203 1100000". */
const ringkas = (j) => j.baris.map((b) => (b.debit > 0n ? `D ${b.akun_id} ${b.debit / 100n}` : `K ${b.akun_id} ${b.kredit / 100n}`));
const cari = (jurnal, jenis, id) => jurnal.find((j) => j.jenis === jenis && j.kejadian_id === id);

test("semua jurnal pembelian seimbang; 19 jurnal Januari 2027; yang sebelum buku dan yang dihapus tidak dijurnal", () => {
  const { jurnal, masalah, peringatan } = susun();
  assert.deepEqual(masalah, []);
  assert.deepEqual(peringatan, []);
  for (const j of jurnal) {
    const d = j.baris.reduce((s, b) => s + b.debit, 0n);
    const k = j.baris.reduce((s, b) => s + b.kredit, 0n);
    assert.equal(d, k, `${j.jenis} ${j.nomor} tidak seimbang`);
    assert.ok(j.tanggal >= MULAI);
    assert.ok(j.nomor);
  }
  const hitung = (jenis) => jurnal.filter((j) => j.jenis === jenis).length;
  assert.equal(jurnal.length, 19);
  assert.equal(hitung("penerimaan_barang"), 6);
  assert.equal(hitung("belanja_tunai"), 1);
  assert.equal(hitung("invoice_supplier"), 4);
  assert.equal(hitung("koreksi_invoice_supplier"), 1);
  assert.equal(hitung("retur_pembelian"), 3);
  assert.equal(hitung("pembayaran_supplier"), 3);
  assert.equal(hitung("pengembalian_supplier"), 1);
  assert.ok(!jurnal.some((j) => j.kejadian_id === P.P7), "Tambah Stok yang dihapus");
  assert.ok(!jurnal.some((j) => j.kejadian_id === B.B5), "pembayaran yang dibatalkan");
  assert.ok(!jurnal.some((j) => [P.P6, P.P8, P.P9, I.I4, B.B2].includes(j.kejadian_id)), "sebelum buku dimulai");
});

test("barang diterima: persediaan per jenis, kebersihan langsung beban, lawan Hutang Pembelian Belum Ditagih", () => {
  const { jurnal } = susun();
  const j = cari(jurnal, "penerimaan_barang", P.P1);
  assert.equal(j.tanggal, "2027-01-05");
  assert.deepEqual(ringkas(j), ["D 110402 1000000", "D 600017 100000", "K 210203 1100000"]);
  assert.equal(j.baris.at(-1).dokumen_operasional_id, P.P1);
  assert.deepEqual(ringkas(cari(jurnal, "penerimaan_barang", P.P2)), ["D 110403 500000", "K 210203 500000"]);
});

test("belanja tunai: Hutang Belum Ditagih dilunasi dari Kas", () => {
  const j = cari(susun().jurnal, "belanja_tunai", P.P4);
  assert.equal(j.tanggal, "2027-01-15");
  assert.deepEqual(ringkas(j), ["D 210203 200000", "K 110101 200000"]);
});

test("invoice dengan rincian ongkir: selisih ke Beban Ongkos Kirim; tanggal = tanggal invoice", () => {
  const j = cari(susun().jurnal, "invoice_supplier", I.I1);
  assert.equal(j.tanggal, "2027-01-06");
  assert.deepEqual(ringkas(j), ["D 210203 1100000", "D 600011 50000", "K 210101 1150000"]);
  assert.equal(j.baris.at(-1).dokumen_operasional_id, I.I1);
});

test("invoice gabungan yang dikoreksi: jurnal invoice memakai nilai awal, koreksinya jurnal sendiri", () => {
  const { jurnal } = susun();
  assert.deepEqual(ringkas(cari(jurnal, "invoice_supplier", I.I2)), ["D 210203 500000", "D 210203 300000", "K 500002 20000", "K 210101 780000"]);
  const k = cari(jurnal, "koreksi_invoice_supplier", KX1);
  assert.equal(k.tanggal, "2027-01-25");
  assert.deepEqual(ringkas(k), ["D 600011 30000", "K 210101 30000"]);
});

test("invoice Januari untuk barang Desember: dijurnal di tanggal invoice; invoice dibayar tunai: lawan Bank", () => {
  const { jurnal } = susun();
  const i3 = cari(jurnal, "invoice_supplier", I.I3);
  assert.equal(i3.tanggal, "2027-01-03");
  assert.deepEqual(ringkas(i3), ["D 210203 600000", "K 210101 600000"]);
  assert.deepEqual(ringkas(cari(jurnal, "invoice_supplier", I.I5)), ["D 210203 120000", "K 110102 120000"]);
});

test("retur: persediaan dikurangi nilai rata-rata, selisih ke HPP; belum ada invoice → Hutang Belum Ditagih", () => {
  const { jurnal } = susun();
  assert.deepEqual(ringkas(cari(jurnal, "retur_pembelian", R.R1)), ["D 210101 50000", "K 110403 45000", "K 500001 5000"]);
  assert.deepEqual(ringkas(cari(jurnal, "retur_pembelian", R.R2)), ["D 210203 40000", "D 500001 2000", "K 110402 42000"]);
  assert.deepEqual(ringkas(cari(jurnal, "retur_pembelian", R.R3)), ["D 210101 10000", "K 600017 10000"]);
});

test("bayar supplier dan uang kembali: Utang Usaha lawan Kas/Bank asal", () => {
  const { jurnal } = susun();
  assert.deepEqual(ringkas(cari(jurnal, "pembayaran_supplier", B.B1)), ["D 210101 1150000", "K 110102 1150000"]);
  assert.deepEqual(ringkas(cari(jurnal, "pengembalian_supplier", K1)), ["D 110102 10000", "K 210101 10000"]);
});

test("cek silang: sisa per invoice dan Hutang Belum Ditagih per Tambah Stok cocok dengan Operasional", () => {
  const { jurnal, p } = susun();
  const c = cekPembelian(jurnal, p, { mulaiBuku: MULAI, akunUtang: "210101", akunBelumDitagih: "210203" });
  assert.deepEqual(c.peringatan, []);
  assert.equal(c.ringkas.invoice_dicek, 3);
  assert.equal(c.ringkas.penerimaan_dicek, 6);
  assert.equal(c.ringkas.belum_ditagih_eats, "360000.00");
  assert.equal(c.ringkas.belum_ditagih_operasional, "360000.00");
});

test("cek silang menemukan beda: pembayaran yang tidak dikirim Operasional", () => {
  const d = contohPembelian();
  d.pembayaran_supplier = d.pembayaran_supplier.filter((b) => b.id !== B.B4);
  const { jurnal, p } = susun(d);
  const c = cekPembelian(jurnal, p, { mulaiBuku: MULAI, akunUtang: "210101", akunBelumDitagih: "210203" });
  assert.equal(c.ringkas.invoice_beda, 1);
  assert.equal(c.peringatan[0].nomor, "INV-KJ-007");
  assert.equal(c.peringatan[0].menurut_eats, "760000.00");
  assert.equal(c.peringatan[0].menurut_operasional, "360000.00");
});

test("akun pembelian belum diatur → masalah (sinkron berhenti), bukan jurnal setengah", () => {
  const { masalah } = susun(contohPembelian(), pemetaan({ utang_usaha: null }));
  assert.ok(masalah.some((m) => m.includes("Utang Usaha (supplier)")), masalah.join(" | "));
});

test("asal uang belanja tunai tidak dikirim → Kas, dengan peringatan", () => {
  const d = contohPembelian();
  d.penerimaan_barang.find((x) => x.id === P.P4).dibayar_tunai_dari = null;
  const { jurnal, peringatan } = susun(d);
  assert.deepEqual(ringkas(cari(jurnal, "belanja_tunai", P.P4)), ["D 210203 200000", "K 110101 200000"]);
  assert.equal(peringatan[0].jenis, "asal_uang_kosong");
});

test("hitungPembelian: migrasi 009 belum dipasang → tidak ada jurnal pembelian, satu peringatan", () => {
  const peta = pemetaan();
  for (const k of KUNCI_PEMBELIAN) peta.adaKunci.delete(k);
  const h = hitungPembelian(contohPembelian(), { mulaiBuku: MULAI, pemetaan: peta });
  assert.equal(h.aktif, false);
  assert.deepEqual(h.jurnal, []);
  assert.deepEqual(h.masalah, []);
  assert.equal(h.peringatan[0].jenis, "pembelian_belum_aktif");
  // Tanpa data pembelian sama sekali (Operasional lama): diam.
  assert.deepEqual(hitungPembelian({ tagihan: [] }, { mulaiBuku: MULAI, pemetaan: peta }).peringatan, []);
});

test("gabungPotongan membawa daftar pembelian dan tidak menggandakannya", () => {
  const d = contohPembelian();
  const g = gabungPotongan([
    { generated_at: "b", tagihan: [], retur: [], pembayaran: [], pengembalian: [], cek: [], cek_dokumen: [], ...d },
    { generated_at: "a", invoice_supplier: d.invoice_supplier, cek_invoice_supplier: d.cek_invoice_supplier },
  ]);
  assert.equal(g.generated_at, "a");
  assert.equal(g.invoice_supplier.length, 5);
  assert.equal(g.cek_invoice_supplier.length, 4);
  assert.equal(g.penerimaan_barang.length, 10);
  assert.ok(!("retur_pembelian" in gabungPotongan([{ generated_at: "a", tagihan: [] }])));
});
