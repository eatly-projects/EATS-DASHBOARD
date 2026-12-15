// Penyusun jurnal otomatis dari kejadian Operasional (spec §5.3; rencana Tahap 4 Task 3).
// Murni: tanpa database dan tanpa server. Data contoh dari test/operasional-tiruan.js.
import test from "node:test";
import assert from "node:assert/strict";
import { bacaKejadian, gabungPotongan } from "../src/features/jurnal-otomatis/kejadian.baca.js";
import { cekDokumen, susunJurnalOtomatis } from "../src/features/jurnal-otomatis/susun.js";
import { contohKejadian, DOKUMEN, ID, REKENING_BCA } from "./operasional-tiruan.js";

const MULAI = "2027-01-01";
const sen = (rupiah) => BigInt(rupiah) * 100n;

function pemetaanUji({ akun = {}, info = {}, rekening = new Map([[REKENING_BCA.id, "akun:bca"]]), akunBank } = {}) {
  const dasar = {
    piutang: "akun:piutang",
    penjualan: "akun:penjualan",
    diskon: "akun:diskon",
    ongkir: "akun:ongkir",
    lainnya: "akun:lainnya",
    retur: "akun:retur",
    kas_tunai: "akun:kas",
    ...akun,
  };
  const TIPE = {
    piutang: "piutang_usaha",
    penjualan: "pendapatan",
    diskon: "pendapatan",
    ongkir: "pendapatan",
    lainnya: "pendapatan_lainnya",
    retur: "pendapatan",
    kas: "kas_bank",
    bca: "kas_bank",
    utama: "kas_bank",
    "bca-lain": "kas_bank",
  };
  const akunInfo = new Map(
    Object.entries(TIPE).map(([k, tipe]) => [
      `akun:${k}`,
      { kode: `K-${k}`, nama: `Akun ${k}`, tipe, nonaktif: false, punya_anak: false, ...(info[`akun:${k}`] ?? {}) },
    ]),
  );
  return {
    akun: dasar,
    akunInfo,
    segmen: { maklon: "dep:maklon", retail: "dep:retail", horeca: "dep:horeca", modern_trade: "dep:mt" },
    rekeningUtama: "akun:utama",
    rekening,
    akunBank: akunBank ?? [
      { id: "akun:bca", bank_nama: "BCA", nomor_rekening_akhir: "1234" },
      { id: "akun:utama", bank_nama: "Mandiri", nomor_rekening_akhir: "" },
    ],
  };
}

function susun(opsi = {}, data = contohKejadian()) {
  return susunJurnalOtomatis(bacaKejadian(data), { mulaiBuku: MULAI, pemetaan: pemetaanUji(opsi) });
}
const cari = (hasil, jenis, kejadianId) => hasil.jurnal.find((j) => j.jenis === jenis && j.kejadian_id === kejadianId);
const ringkasBaris = (j) => j.baris.map((b) => [b.akun_id, b.debit, b.kredit, b.departemen_id]);

test("tagihan CO: Piutang dan Diskon di debit; Penjualan, Ongkir, Lain-lain di kredit; lini bisnis Maklon; dokumen di baris Piutang", () => {
  const h = susun();
  const j = cari(h, "tagihan", DOKUMEN.d1.id);
  assert.ok(j, "jurnal tagihan CO 01 tidak ada");
  assert.equal(j.nomor, "01/boomboo/I/2027");
  assert.equal(j.tanggal, "2027-01-05");
  assert.equal(j.keterangan, "Penjualan 01/boomboo/I/2027 ke PT Maju Rasa");
  assert.match(j.url_operasional, /^https:\/\//);
  assert.deepEqual(ringkasBaris(j), [
    ["akun:piutang", sen(1150000), 0n, "dep:maklon"],
    ["akun:diskon", sen(50000), 0n, "dep:maklon"],
    ["akun:penjualan", 0n, sen(1000000), "dep:maklon"],
    ["akun:ongkir", 0n, sen(150000), "dep:maklon"],
    ["akun:lainnya", 0n, sen(50000), "dep:maklon"],
  ]);
  assert.equal(j.baris[0].dokumen_operasional_id, DOKUMEN.d1.id);
  assert.equal(j.baris[3].catatan, "Ongkos kirim Paxel");
  assert.deepEqual(h.masalah, []);
});

test("tagihan batal tidak dijurnal", () => {
  const h = susun();
  assert.equal(cari(h, "tagihan", DOKUMEN.d6.id), undefined);
  assert.equal(cari(h, "tagihan", DOKUMEN.d4.id), undefined);
});

test("retur batal tidak dijurnal", () => {
  assert.equal(cari(susun(), "retur", ID.returBatalD5), undefined);
});

test("dokumen sebelum buku: tagihan tidak dijurnal, pembayarannya di 2027 dijurnal ke rekening utama", () => {
  const h = susun();
  assert.equal(cari(h, "tagihan", DOKUMEN.d3.id), undefined);
  const j = cari(h, "pembayaran", ID.bayarD3);
  assert.deepEqual(ringkasBaris(j), [
    ["akun:utama", sen(500000), 0n, null],
    ["akun:piutang", 0n, sen(500000), "dep:retail"],
  ]);
  // Kejadian November–Desember 2026 tidak pernah ikut.
  assert.ok(h.jurnal.every((x) => x.tanggal >= MULAI));
});

test("pembayaran menunggu dilewati; transfer ke akun pemetaan rekening; tunai ke Kas; cocok otomatis BCA 1234", () => {
  const h = susun();
  assert.equal(cari(h, "pembayaran", ID.buktiMenungguD1), undefined);
  assert.equal(cari(h, "pembayaran", ID.bayarD1).baris[0].akun_id, "akun:bca");
  assert.deepEqual(ringkasBaris(cari(h, "pembayaran", ID.bayarTunaiD2)), [
    ["akun:kas", sen(700000), 0n, null],
    ["akun:piutang", 0n, sen(700000), "dep:horeca"],
  ]);
  const otomatis = susun({ rekening: new Map() });
  assert.equal(cari(otomatis, "pembayaran", ID.bayarD1).baris[0].akun_id, "akun:bca");
});

test("rekening tak terpasang menjadi masalah yang menyebut bank dan nomor akhir", () => {
  const h = susun({ rekening: new Map(), akunBank: [{ id: "akun:utama", bank_nama: "Mandiri", nomor_rekening_akhir: "" }] });
  assert.deepEqual(h.masalah, [
    "Rekening BCA nomor akhir 1234 dari Operasional belum dipasangkan ke akun Kas & Bank. Atur di Pengaturan › Pemetaan Operasional.",
  ]);
  // Dua akun BCA 1234 = tidak jelas, juga masalah.
  const kembar = susun({
    rekening: new Map(),
    akunBank: [
      { id: "akun:bca", bank_nama: "BCA", nomor_rekening_akhir: "1234" },
      { id: "akun:bca-lain", bank_nama: "bca", nomor_rekening_akhir: "1234" },
    ],
  });
  assert.equal(kembar.masalah.length, 1);
});

test("retur: Retur Penjualan di debit, Piutang di kredit", () => {
  const j = cari(susun(), "retur", ID.returD2);
  assert.equal(j.nomor, "NR-01/II/2027");
  assert.equal(j.keterangan, "Retur NR-01/II/2027 untuk 01-Boomboo-PO/I/2027 (Resto Sederhana)");
  assert.deepEqual(ringkasBaris(j), [
    ["akun:retur", sen(300000), 0n, "dep:horeca"],
    ["akun:piutang", 0n, sen(300000), "dep:horeca"],
  ]);
  assert.equal(j.baris[1].dokumen_operasional_id, DOKUMEN.d2.id);
});

test("pengembalian transfer: Piutang di debit, Bank rekening asal di kredit", () => {
  const j = cari(susun(), "pengembalian", ID.kembaliD1);
  assert.equal(j.keterangan, "Pengembalian uang 01/boomboo/I/2027 ke PT Maju Rasa");
  assert.deepEqual(ringkasBaris(j), [
    ["akun:piutang", sen(100000), 0n, "dep:maklon"],
    ["akun:bca", 0n, sen(100000), null],
  ]);
});

test("pindah dokumen: satu jurnal Piutang CO asal di debit dan Piutang CO tujuan di kredit, tanpa Kas & Bank", () => {
  const h = susun();
  const j = cari(h, "pindah_dokumen", ID.pindahDariD4);
  assert.equal(j.keterangan, "Pindah uang 02/boomboo/I/2027 ke 03/boomboo/II/2027 (PT Maju Rasa)");
  assert.deepEqual(ringkasBaris(j), [
    ["akun:piutang", sen(400000), 0n, null],
    ["akun:piutang", 0n, sen(400000), "dep:maklon"],
  ]);
  assert.deepEqual(j.baris.map((b) => b.dokumen_operasional_id), [DOKUMEN.d4.id, DOKUMEN.d5.id]);
  assert.equal(cari(h, "pembayaran", ID.pindahKeD5), undefined);
  assert.equal(cari(h, "pengembalian", ID.pindahDariD4), undefined);
});

test("pasangan pindah dokumen yang batal tidak dijurnal", () => {
  const data = contohKejadian({
    ubah: (k) => {
      k.pengembalian.find((p) => p.id === ID.pindahDariD4).batal_at = "2027-02-11";
      k.pembayaran = k.pembayaran.filter((p) => p.id !== ID.pindahKeD5);
    },
  });
  const h = susun({}, data);
  assert.equal(cari(h, "pindah_dokumen", ID.pindahDariD4), undefined);
  assert.deepEqual(h.masalah, []);
});

test("pindah dokumen tanpa pasangan menjadi masalah", () => {
  const data = contohKejadian({ ubah: (k) => (k.pembayaran = k.pembayaran.filter((p) => p.id !== ID.pindahKeD5)) });
  assert.deepEqual(susun({}, data).masalah, ["Pasangan pindah dokumen 02/boomboo/I/2027 tidak ditemukan."]);
});

test("segmen kosong: tanpa lini bisnis", () => {
  const j = cari(susun(), "pembayaran", ID.bayarD4);
  assert.equal(j.baris[1].departemen_id, null);
});

test("baris Kas & Bank tanpa lini bisnis dan otomatis", () => {
  for (const j of susun().jurnal) {
    for (const b of j.baris) {
      const kas = ["akun:bca", "akun:kas", "akun:utama"].includes(b.akun_id);
      assert.equal(b.otomatis, kas, `${j.nomor} ${b.akun_id}`);
      if (kas) assert.equal(b.departemen_id, null);
    }
  }
});

test("akun pemetaan kosong menjadi masalah berlabel", () => {
  const h = susun({ akun: { ongkir: null } });
  assert.deepEqual(h.masalah, ["Akun untuk Pendapatan Ongkir belum diatur di Pengaturan › Pemetaan Operasional."]);
});

test("akun pemetaan tidak bisa dipakai (nonaktif atau punya sub akun)", () => {
  const nonaktif = susun({ info: { "akun:penjualan": { nonaktif: true } } });
  assert.deepEqual(nonaktif.masalah, [
    "Akun K-penjualan Akun penjualan untuk Penjualan tidak bisa dipakai (nonaktif atau akun induk). Ganti di Pengaturan › Pemetaan Operasional.",
  ]);
  const induk = susun({ info: { "akun:bca": { punya_anak: true } } });
  assert.equal(induk.masalah.length, 1);
  assert.match(induk.masalah[0], /^Akun K-bca Akun bca untuk Rekening BCA nomor akhir 1234 tidak bisa dipakai/);
});

test("akun pemetaan dengan tipe yang tidak boleh menjadi masalah", () => {
  const ongkir = susun({ info: { "akun:ongkir": { tipe: "beban" } } });
  assert.deepEqual(ongkir.masalah, [
    "Akun K-ongkir Akun ongkir untuk Pendapatan Ongkir tidak bisa dipakai: tipenya Beban. Ganti di Pengaturan › Pemetaan Operasional.",
  ]);
  const bank = susun({ info: { "akun:bca": { tipe: "pendapatan" } } });
  assert.equal(bank.masalah.length, 1);
  assert.match(bank.masalah[0], /^Akun K-bca Akun bca untuk Rekening BCA nomor akhir 1234 tidak bisa dipakai: tipenya Pendapatan\./);
});

test("kejadian bernilai nol tidak menjadi jurnal kosong", () => {
  const nol = "ff000000-0000-4000-8000-000000000099";
  const data = contohKejadian({ ubah: (k) => k.retur.push({ ...k.retur.find((r) => r.id === ID.returD2), id: nol, nomor: "NR-09/II/2027", nilai: 0 }) });
  const h = susun({}, data);
  assert.equal(cari(h, "retur", nol), undefined);
  assert.ok(h.jurnal.every((j) => j.baris.length > 0));
  assert.deepEqual(h.masalah, []);
});

test("pembayaran invoice tanpa CO: Kas/Bank di debit, Penjualan di kredit, tanpa lini bisnis", () => {
  const h = susun();
  const j = cari(h, "invoice_tanpa_co", ID.invTanpaCoJan);
  assert.ok(j, "jurnal invoice tanpa CO tidak ada");
  assert.equal(j.nomor, "01-Boomboo-INV/I/2027");
  assert.equal(j.tanggal, "2027-01-18");
  assert.equal(j.keterangan, "Penjualan 01-Boomboo-INV/I/2027 (invoice tanpa CO) dari Resto Sederhana");
  assert.deepEqual(ringkasBaris(j), [
    ["akun:bca", sen(250000), 0n, null],
    ["akun:penjualan", 0n, sen(250000), null],
  ]);
  assert.equal(j.baris[0].otomatis, true);
  assert.ok(j.baris.every((b) => b.dokumen_operasional_id === null), "invoice tanpa CO bukan piutang");
  // Yang bertanggal sebelum buku tidak dijurnal.
  assert.equal(cari(h, "invoice_tanpa_co", ID.invTanpaCoNov), undefined);
});

test("data lama tanpa daftar pembayaran_invoice_tanpa_co tetap terbaca", () => {
  const data = contohKejadian();
  delete data.pembayaran_invoice_tanpa_co;
  const h = susun({}, data);
  assert.deepEqual(h.masalah, []);
  assert.equal(h.jurnal.filter((j) => j.jenis === "invoice_tanpa_co").length, 0);
});

test("pembayaran atas dokumen batal tetap dijurnal dan memberi peringatan dokumen_batal_dibayar", () => {
  const data = contohKejadian({
    ubah: (k) => {
      k.pengembalian = k.pengembalian.filter((p) => p.id !== ID.pindahDariD4);
      k.pembayaran = k.pembayaran.filter((p) => p.id !== ID.pindahKeD5);
    },
  });
  const h = susun({}, data);
  assert.ok(cari(h, "pembayaran", ID.bayarD4));
  assert.deepEqual(h.peringatan, [
    {
      jenis: "dokumen_batal_dibayar",
      nomor: "02/boomboo/I/2027",
      url_operasional: data.tagihan.find((t) => t.id === DOKUMEN.d4.id).url_operasional,
      customer: "PT Maju Rasa",
      jumlah: "400000.00",
    },
  ]);
  assert.deepEqual(susun().peringatan, []);
});

test("setiap jurnal seimbang", () => {
  const h = susun();
  assert.ok(h.jurnal.length >= 8);
  for (const j of h.jurnal) {
    const d = j.baris.reduce((s, b) => s + b.debit, 0n);
    const k = j.baris.reduce((s, b) => s + b.kredit, 0n);
    assert.equal(d, k, j.nomor);
    assert.ok(j.baris.every((b) => (b.debit > 0n) !== (b.kredit > 0n)), `${j.nomor} punya baris nol`);
  }
});

test("cekDokumen: cocok tanpa peringatan; pembayaran dihilangkan → peringatan dengan kedua angka; dokumen 2026 dilewati", () => {
  const k = bacaKejadian(contohKejadian());
  const pemetaan = pemetaanUji();
  const { jurnal } = susunJurnalOtomatis(k, { mulaiBuku: MULAI, pemetaan });
  assert.deepEqual(cekDokumen(jurnal, k, { mulaiBuku: MULAI, akunPiutang: "akun:piutang" }), []);

  const tanpaBayar = jurnal.filter((j) => j.kejadian_id !== ID.bayarTunaiD2);
  const p = cekDokumen(tanpaBayar, k, { mulaiBuku: MULAI, akunPiutang: "akun:piutang" });
  assert.equal(p.length, 1);
  assert.deepEqual(
    { jenis: p[0].jenis, nomor: p[0].nomor, menurut_eats: p[0].menurut_eats, menurut_operasional: p[0].menurut_operasional },
    { jenis: "cek_dokumen", nomor: "01-Boomboo-PO/I/2027", menurut_eats: "1700000.00", menurut_operasional: "1000000.00" },
  );
  // CO 09/XII/2026 ada di cek_dokumen tetapi tagihannya sebelum buku: tidak diperiksa walau angkanya beda.
  assert.ok(k.cek_dokumen.some((c) => c.id_dokumen === DOKUMEN.d3.id));
  assert.ok(!p.some((x) => x.nomor === DOKUMEN.d3.nomor));
});

for (const [nama, ubah] of [
  ["rupiah pecahan", (k) => (k.pembayaran[0].jumlah = 1150000.5)],
  ["rupiah negatif", (k) => (k.retur[0].nilai = -300000)],
  ["segmen asing", (k) => (k.tagihan[0].segmen = "grosir")],
  ["nomor kosong", (k) => (k.retur[0].nomor = "")],
  ["total tidak cocok", (k) => (k.tagihan[1].total = 1999999)],
  ["tanggal tidak sah", (k) => (k.pembayaran[0].tanggal = "2027-13-01")],
  ["metode asing", (k) => (k.pembayaran[0].metode = "cek")],
  ["kode biaya asing", (k) => (k.tagihan[0].biaya_tambahan[0].kode = "asuransi")],
  ["id bukan uuid", (k) => (k.pembayaran[0].id = "bayar-1")],
  ["id dokumen bukan uuid", (k) => (k.retur[0].dokumen.id = "dok-1")],
  ["invoice tanpa CO yang belum dikonfirmasi", (k) => (k.pembayaran_invoice_tanpa_co[0].status = "menunggu")],
  ["invoice tanpa CO berjenis dokumen lain", (k) => (k.pembayaran_invoice_tanpa_co[0].dokumen.jenis = "co")],
]) {
  test(`bacaKejadian menolak ${nama}`, () => {
    const data = contohKejadian();
    ubah(data);
    assert.throws(
      () => bacaKejadian(data),
      (e) => e.status === 502 && e.code === "OPERASIONAL_TIDAK_DIKENALI" && e.message === "Isi data kejadian dari Operasional tidak bisa dibaca.",
    );
  });
}

test("id huruf besar diseragamkan ke huruf kecil", () => {
  const data = contohKejadian();
  data.pembayaran[0].id = "EE000000-0000-4000-8000-000000000001";
  assert.equal(bacaKejadian(data).pembayaran[0].id, ID.bayarD1);
});

test("gabungPotongan tidak menduplikasi kejadian yang muncul di dua potongan", () => {
  const penuh = contohKejadian();
  const a = { ...penuh, generated_at: "2027-03-01T03:00:05.000Z" };
  const b = { ...penuh, generated_at: "2027-03-01T03:00:01.000Z", cek: [{ nama: "id unik", ok: true }] };
  const g = gabungPotongan([a, b]);
  assert.equal(g.tagihan.length, penuh.tagihan.length);
  assert.equal(g.pembayaran.length, penuh.pembayaran.length);
  assert.equal(g.cek_dokumen.length, penuh.cek_dokumen.length);
  assert.equal(g.generated_at, "2027-03-01T03:00:01.000Z");
  assert.equal(g.cek.length, 4);
  assert.equal(g.pembayaran_invoice_tanpa_co.length, penuh.pembayaran_invoice_tanpa_co.length);
});
