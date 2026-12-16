// Tahap F (saldo awal pembelian per 31 Desember 2026, uji berdampingan Januari 2027) dan tahap E (Cek
// Pembelian): posisi Operasional vs Buku Besar EATS. Fungsi murni; angka dihitung tangan dari pembelian-contoh.js.
import { test } from "node:test";
import assert from "node:assert/strict";
import { bacaHutang, bacaPembelian } from "../src/features/pembelian/pembelian.baca.js";
import { bandingkanPosisi, daftarPosisi, jumlahPosisi, posisiOperasional } from "../src/features/pembelian/pembelian.posisi.js";
import { susunJurnalPembelian } from "../src/features/pembelian/pembelian.susun.js";
import { buatPemakai } from "../src/features/jurnal-otomatis/susun.js";
import { REKENING_BCA } from "./operasional-tiruan.js";
import { contohHutang, contohPembelian, I, P } from "./pembelian-contoh.js";

const AKUN = { utang_usaha: "210101", hutang_belum_ditagih: "210203", persediaan_bahan_baku: "110402", persediaan_packaging: "110403" };
const MULAI = "2027-01-01";
const rp = (n) => BigInt(n) * 100n;

const posisi = (per, hutang) => posisiOperasional(bacaPembelian(contohPembelian()), bacaHutang(hutang), { per });

/** Jurnal pembelian Januari (seperti sinkron) diubah ke bentuk mutasi Buku Besar. */
function mutasiJanuari() {
  const peta = {
    adaKunci: new Set(),
    akun: { kas_tunai: "110101", beban_kebersihan: "600017", ongkir_pembelian: "600011", diskon_pembelian: "500002", lainnya_pembelian: "600016", hpp: "500001", ...AKUN },
    akunInfo: new Map(),
    segmen: {},
    rekeningUtama: "110102",
    rekening: new Map([[REKENING_BCA.id, "110102"]]),
    akunBank: [],
  };
  const { jurnal } = susunJurnalPembelian(bacaPembelian(contohPembelian()), { mulaiBuku: MULAI, pemakai: buatPemakai(peta, new Set()) });
  return jurnal.flatMap((j) => j.baris.map((b) => ({ akun_id: b.akun_id, dokumen_operasional_id: b.dokumen_operasional_id, debit: b.debit, kredit: b.kredit })));
}
/** Saldo awal 31 Desember 2026 seperti diisi Finance di Akun Perkiraan (tanpa dokumen). */
const SALDO_AWAL = [
  { akun_id: "210101", dokumen_operasional_id: null, debit: 0n, kredit: rp(500000) },
  { akun_id: "210203", dokumen_operasional_id: null, debit: 0n, kredit: rp(850000) },
  { akun_id: "110402", dokumen_operasional_id: null, debit: rp(3000000), kredit: 0n },
  { akun_id: "110403", dokumen_operasional_id: null, debit: rp(1000000), kredit: 0n },
];

test("saldo awal per 31 Desember 2026: hutang hanya invoice bertanggal sampai 31 Des, barang Desember yang invoicenya Januari masuk Belum Ditagih", () => {
  const x = posisi("2026-12-31", contohHutang("2026-12-31"));
  assert.deepEqual([...x.utang.keys()], [I.I4]);
  assert.equal(jumlahPosisi(x.utang), "500000.00");
  assert.deepEqual(daftarPosisi(x.belum).map((b) => [b.id, b.nilai]), [
    [P.P8, "250000.00"],
    [P.P6, "600000.00"],
  ]);
  assert.equal(jumlahPosisi(x.belum), "850000.00");
  assert.equal(x.persediaan.bahan_baku, rp(3000000));
  assert.equal(x.persediaan.packaging, rp(1000000));
  assert.equal(x.persediaan.opname.tanggal, "2026-12-31");
  assert.deepEqual(x.peringatan, []);
});

test("saldo awal belum diisi: semua beda sebesar saldo awal yang disarankan", () => {
  const x = bandingkanPosisi(posisi("2026-12-31", contohHutang("2026-12-31")), [], { mulai: MULAI, akun: AKUN });
  assert.equal(x.saldo.utang_usaha.selisih, "-500000.00");
  assert.equal(x.saldo.belum_ditagih.selisih, "-850000.00");
  assert.equal(x.saldo.persediaan_bahan_baku.selisih, "-3000000.00");
  assert.equal(x.ringkas.invoice_dicek, 0, "tidak ada invoice di dalam buku pada 31 Desember");
  const y = bandingkanPosisi(posisi("2026-12-31", contohHutang("2026-12-31")), SALDO_AWAL, { mulai: MULAI, akun: AKUN });
  for (const s of Object.values(y.saldo)) assert.equal(s.cocok, true);
});

test("uji berdampingan Januari 2027: saldo awal + jurnal Januari = Operasional per 31 Januari", () => {
  const x = posisi("2027-01-31", contohHutang());
  assert.equal(jumlahPosisi(x.utang), "1260000.00");
  assert.equal(jumlahPosisi(x.belum), "610000.00");
  const b = bandingkanPosisi(x, [...SALDO_AWAL, ...mutasiJanuari()], { mulai: MULAI, akun: AKUN });
  assert.equal(b.saldo.utang_usaha.cocok, true, JSON.stringify(b.saldo.utang_usaha));
  assert.equal(b.saldo.belum_ditagih.cocok, true, JSON.stringify(b.saldo.belum_ditagih));
  assert.deepEqual(b.beda, []);
  assert.equal(b.ringkas.invoice_dicek, 3); // I1, I2, I3 (I4 bertanggal Desember)
  assert.equal(b.ringkas.penerimaan_dicek, 1); // P5
  // Persediaan baru sama setelah HPP Januari dijurnal (tahap G): bahan baku 3.000.000 + 1.600.000 − 42.000.
  assert.equal(b.saldo.persediaan_bahan_baku.eats, "4558000.00");
  assert.equal(b.saldo.persediaan_bahan_baku.operasional, "3500000.00");
});

test("koreksi invoice sesudah tanggal posisi tidak ikut (/hutang memakai nilai invoice terkini)", () => {
  const x = posisi("2027-01-20", contohHutang());
  assert.equal(x.utang.get(I.I2).sen, rp(330000)); // 360.000 − koreksi 30.000 tanggal 25 Januari
});

test("invoice bertanggal sesudah posisi tetapi sudah dibayar → peringatan", () => {
  const h = contohHutang("2026-12-31");
  h.baris[0].dibayar_rp = 100000;
  h.baris[0].sisa_rp = 500000;
  const x = posisi("2026-12-31", h);
  assert.equal(x.peringatan[0].jenis, "dibayar_sebelum_invoice");
});

test("tanpa stok opname sampai tanggal posisi → peringatan, persediaan tidak dihitung", () => {
  const d = contohPembelian();
  d.nilai_persediaan = [];
  const x = posisiOperasional(bacaPembelian(d), bacaHutang(contohHutang("2026-12-31")), { per: "2026-12-31" });
  assert.equal(x.persediaan, null);
  assert.equal(x.peringatan[0].jenis, "opname_tidak_ada");
});
