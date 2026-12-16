// Tahap G: HPP bulanan dari stok opname akhir bulan (fungsi murni). Angka dari pembelian-contoh.js:
//   bahan baku  3.000.000 + 1.600.000 (P1, P4, P5) − 42.000 (retur R2, nilai stok) − 3.500.000 = 1.058.000
//   packaging   1.000.000 +   920.000 (P2, P3, P10; P7 dihapus) − 45.000 (R1) − 1.400.000 =   475.000
import { test } from "node:test";
import assert from "node:assert/strict";
import { bacaPembelian } from "../src/features/pembelian/pembelian.baca.js";
import { susunHppBulanan } from "../src/features/pembelian/pembelian.hpp.js";
import { hitungPembelian } from "../src/features/pembelian/pembelian.jurnal.js";
import { buatPemakai } from "../src/features/jurnal-otomatis/susun.js";
import { contohPembelian, O } from "./pembelian-contoh.js";

const AKUN = { hpp: "500001", persediaan_bahan_baku: "110402", persediaan_packaging: "110403" };
const akun = (k) => AKUN[k];
const ringkas = (j) => j.baris.map((b) => (b.debit > 0n ? `D ${b.akun_id} ${b.debit / 100n}` : `K ${b.akun_id} ${b.kredit / 100n}`));

test("HPP Januari 2027 dari opname 31 Des dan 31 Jan", () => {
  const h = susunHppBulanan(bacaPembelian(contohPembelian()), { mulaiBuku: "2027-01-01", akun });
  assert.deepEqual(h.peringatan, []);
  assert.equal(h.jurnal.length, 1);
  const j = h.jurnal[0];
  assert.equal(j.jenis, "hpp_bulanan");
  assert.equal(j.kejadian_id, O.O1);
  assert.equal(j.tanggal, "2027-01-31");
  assert.equal(j.nomor, "HPP Januari 2027");
  assert.deepEqual(ringkas(j), ["D 500001 1058000", "K 110402 1058000", "D 500001 475000", "K 110403 475000"]);
  assert.deepEqual(h.rincian[0].per_kelompok.persediaan_bahan_baku, {
    awal: "3000000.00",
    masuk: "1600000.00",
    retur: "42000.00",
    akhir: "3500000.00",
    hpp: "1058000.00",
  });
});

test("opname pertama tanpa opname sebelumnya: tidak ada jurnal, ada peringatan", () => {
  const d = contohPembelian();
  d.nilai_persediaan = d.nilai_persediaan.filter((o) => o.id === O.O1);
  const h = susunHppBulanan(bacaPembelian(d), { mulaiBuku: "2027-01-01", akun });
  assert.deepEqual(h.jurnal, []);
  assert.equal(h.peringatan[0].jenis, "opname_awal_tidak_ada");
});

test("opname bukan akhir bulan dan bulan yang terlewat diberi peringatan; stok naik tanpa pembelian → HPP minus", () => {
  const d = contohPembelian();
  const o1 = d.nilai_persediaan.find((o) => o.id === O.O1);
  o1.tanggal = "2027-03-15";
  o1.barang[1].nilai = 3000000; // packaging naik dari 1.000.000 tanpa cukup pembelian
  o1.total_nilai = o1.barang.reduce((s, b) => s + b.nilai, 0);
  const h = susunHppBulanan(bacaPembelian(d), { mulaiBuku: "2027-01-01", akun });
  const jenis = h.peringatan.map((p) => p.jenis);
  assert.ok(jenis.includes("opname_bukan_akhir_bulan"));
  assert.equal(jenis.filter((x) => x === "bulan_tanpa_opname").length, 2); // Januari dan Februari
  assert.ok(jenis.includes("hpp_minus"));
  assert.deepEqual(ringkas(h.jurnal[0]).slice(2), ["D 110403 1125000", "K 500001 1125000"]); // 1.000.000 + 920.000 − 45.000 − 3.000.000
});

test("hitungPembelian memasukkan HPP bulanan; tanpa daftar nilai_persediaan tidak ada HPP", () => {
  const pemetaan = {
    adaKunci: new Set(["persediaan_bahan_baku", "persediaan_packaging", "beban_kebersihan", "hutang_belum_ditagih", "utang_usaha", "ongkir_pembelian", "diskon_pembelian", "lainnya_pembelian", "hpp"]),
    akun: { kas_tunai: "110101", persediaan_bahan_baku: "110402", persediaan_packaging: "110403", beban_kebersihan: "600017", hutang_belum_ditagih: "210203", utang_usaha: "210101", ongkir_pembelian: "600011", diskon_pembelian: "500002", lainnya_pembelian: "600016", hpp: "500001" },
    akunInfo: new Map(),
    segmen: {},
    rekeningUtama: "110102",
    rekening: new Map(),
    akunBank: [{ id: "110102", bank_nama: "BCA", nomor_rekening_akhir: "1234" }],
  };
  const h = hitungPembelian(contohPembelian(), { mulaiBuku: "2027-01-01", pemetaan });
  assert.deepEqual(h.masalah, []);
  assert.equal(h.jurnal.filter((j) => j.jenis === "hpp_bulanan").length, 1);
  const d = contohPembelian();
  delete d.nilai_persediaan;
  assert.equal(hitungPembelian(d, { mulaiBuku: "2027-01-01", pemetaan }).jurnal.filter((j) => j.jenis === "hpp_bulanan").length, 0);
});
