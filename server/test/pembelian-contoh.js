// Data pembelian contoh berbentuk jawaban Operasional (kontrak INTEGRASI-EAATS.md bagian 11–12, termasuk T417
// dan T449). Buku EATS mulai 1 Januari 2027. Angka di bawah dihitung tangan; tes pembelian memakainya.
//
// Penerimaan barang (Tambah Stok):
//   P1  5 Jan  Sayur Segar  bahan 1.000.000 + kebersihan 100.000   → invoice I1
//   P2  8 Jan  Kemasan Jaya packaging 500.000                       → invoice gabungan I2
//   P3 12 Jan  Kemasan Jaya packaging 300.000                       → invoice gabungan I2
//   P4 15 Jan  Sayur Segar  bahan 200.000  dibayar tunai dari kas
//   P5 20 Jan  Sayur Segar  bahan 400.000  ditagih nanti (210203)
//   P6 28 Des  Sayur Segar  bahan 600.000  → invoice I3 bertanggal 3 Jan 2027
//   P7 22 Jan  Kemasan Jaya packaging 50.000, dihapus 23 Jan
//   P8 20 Des  Sayur Segar  bahan 250.000  ditagih nanti (saldo awal 210203)
//   P9 10 Des  Kemasan Jaya packaging 800.000 → invoice I4 10 Des (saldo awal Utang Usaha)
//   P10 18 Jan Kemasan Jaya packaging 120.000 → invoice I5 "sudah dibayar tunai" dari BCA
// Invoice: I1 1.150.000 (ongkir 50.000), I2 awal 780.000 (potongan 20.000) lalu dikoreksi +30.000 pada 25 Jan,
//          I3 600.000, I4 800.000, I5 120.000 tunai.
// Bayar: B1 I1 1.150.000 (20 Jan, BCA), B2 I4 300.000 (15 Des, tunai), B3 I4 200.000 (10 Jan, BCA),
//        B4 I2 400.000 (26 Jan, BCA), B5 I2 100.000 (27 Jan, dibatalkan 28 Jan).
// Retur: R1 14 Jan dari P2 (I2) 50.000, nilai persediaan 45.000; R2 21 Jan dari P5 (tanpa invoice) 40.000, nilai
//        persediaan 42.000; R3 7 Jan dari P1 (I1) kebersihan 10.000. Uang kembali K1 I1 10.000 (28 Jan, BCA).
// Stok opname: O0 31 Des 2026 bahan 3.000.000 packaging 1.000.000; O1 31 Jan 2027 bahan 3.500.000 packaging 1.400.000.
import { REKENING_BCA } from "./operasional-tiruan.js";

const uid = (awal, n) => `${awal}-0000-4000-8000-${String(n).padStart(12, "0")}`;
const URL = "https://boomboo-operations.vercel.app";

export const SUPPLIER = {
  sayur: { id: uid("b8000000", 1), kode: "S-0001", nama: "Sayur Segar" },
  kemasan: { id: uid("b8000000", 2), kode: "S-0002", nama: "Kemasan Jaya" },
};
export const P = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`P${i + 1}`, uid("b1000000", i + 1)]));
export const I = Object.fromEntries(Array.from({ length: 5 }, (_, i) => [`I${i + 1}`, uid("b2000000", i + 1)]));
export const B = Object.fromEntries(Array.from({ length: 5 }, (_, i) => [`B${i + 1}`, uid("b3000000", i + 1)]));
export const R = Object.fromEntries(Array.from({ length: 3 }, (_, i) => [`R${i + 1}`, uid("b4000000", i + 1)]));
export const K1 = uid("b5000000", 1);
export const KX1 = uid("b6000000", 1);
export const O = { O0: uid("b7000000", 0), O1: uid("b7000000", 1) };

const urlInv = (id) => `${URL}/tagihan-supplier/${id}`;
const urlStok = `${URL}/stok-gudang?tab=tambah-kurang`;
const KATEGORI = { bahan_baku: "bahan_masakan", packaging: "packaging", cleaning: "cleaning" };
const baris = (jenis, total, nama = jenis) => ({ barang_id: null, nama, kategori: KATEGORI[jenis], jenis_barang: jenis, jumlah: 1, satuan: "pak", total });

function terima(id, tanggal, supplier, isi, { invoice_id = null, status_bayar = invoice_id ? "ditagih" : "belum_ditagih", dibayar_tunai_dari = null, batal_at = null } = {}) {
  return {
    id,
    tanggal,
    supplier,
    po: null,
    invoice_id,
    url_operasional: invoice_id ? urlInv(invoice_id) : urlStok,
    total: isi.reduce((s, b) => s + b.total, 0),
    baris: isi,
    diubah_at: `${tanggal}T03:00:00.000Z`,
    batal_at,
    status_bayar,
    dibayar_tunai_dari,
  };
}

function invoice(id, nomor, penerimaan_ids, tanggal, supplier, { tanggal_invoice = tanggal, total, total_awal = total, nilai_barang, rincian_selisih = null, dibayar_tunai = false, dibayar_tunai_dari = null }) {
  return {
    id,
    nomor,
    penerimaan_id: penerimaan_ids.at(-1),
    penerimaan_ids,
    tanggal,
    supplier,
    po: null,
    jatuh_tempo: null,
    dibayar_tunai,
    total,
    dicatat_at: `${tanggal_invoice}T04:00:00.000Z`,
    diubah_at: `${tanggal_invoice}T04:00:00.000Z`,
    batal_at: null,
    url_operasional: urlInv(id),
    tanggal_invoice,
    total_awal,
    nilai_barang,
    rincian_selisih,
    dibayar_tunai_dari,
  };
}

function bayar(id, invoiceId, nomor, supplier, tanggal, jumlah, { metode = "transfer", batal_at = null } = {}) {
  return {
    id,
    invoice: { id: invoiceId, nomor, batal_at: null },
    penerimaan_id: null,
    supplier,
    po: null,
    url_operasional: urlInv(invoiceId),
    tanggal,
    diubah_at: `${tanggal}T05:00:00.000Z`,
    batal_at,
    jumlah,
    metode,
    rekening_asal: metode === "transfer" ? REKENING_BCA : null,
    referensi_transfer: null,
  };
}

function retur(id, nomor, tanggal, supplier, penerimaanId, invoiceRef, isi) {
  const nilaiPersediaan = isi.every((b) => b.nilai_persediaan !== null) ? isi.reduce((s, b) => s + b.nilai_persediaan, 0) : null;
  return {
    id,
    nomor,
    tanggal,
    supplier,
    po: null,
    penerimaan_id: penerimaanId,
    invoice: invoiceRef,
    alasan: "Barang rusak",
    total: isi.reduce((s, b) => s + b.nilai, 0),
    nilai_persediaan: nilaiPersediaan,
    baris: isi.map((b) => ({ barang_id: null, nama: b.jenis, kategori: KATEGORI[b.jenis], jenis_barang: b.jenis, jumlah: 1, satuan: "pak", nilai: b.nilai, harga_rata_satuan: null, nilai_persediaan: b.nilai_persediaan })),
    dicatat_at: `${tanggal}T06:00:00.000Z`,
    diubah_at: `${tanggal}T06:00:00.000Z`,
    batal_at: null,
    url_operasional: invoiceRef ? urlInv(invoiceRef.id) : urlStok,
  };
}

function opname(id, tanggal, nilai) {
  const barang = Object.entries(nilai).map(([jenis, n]) => ({
    barang_id: null,
    nama: jenis,
    kategori: KATEGORI[jenis],
    jenis_barang: jenis,
    satuan: "pak",
    jumlah: 1,
    dihitung_di_opname: true,
    harga_satuan: n,
    nilai: n,
  }));
  return {
    id,
    tanggal,
    dihitung_at: `${tanggal}T10:00:00.000Z`,
    disetujui_at: `${tanggal}T11:00:00.000Z`,
    diubah_at: `${tanggal}T11:00:00.000Z`,
    url_operasional: `${URL}/stok-gudang/opname/${id}?tab=opname`,
    metode_harga: "rata_rata",
    jumlah_barang: barang.length,
    jumlah_barang_dihitung: barang.length,
    jumlah_barang_tanpa_harga: 0,
    total_nilai: barang.reduce((s, b) => s + b.nilai, 0),
    barang,
  };
}

const S = SUPPLIER;

/** Daftar pembelian penuh (semua tanggal) seperti di jawaban /kejadian, sebelum disaring per rentang. */
export function contohPembelian() {
  return {
    penerimaan_barang: [
      terima(P.P1, "2027-01-05", S.sayur, [baris("bahan_baku", 1000000), baris("cleaning", 100000)], { invoice_id: I.I1 }),
      terima(P.P2, "2027-01-08", S.kemasan, [baris("packaging", 500000)], { invoice_id: I.I2 }),
      terima(P.P3, "2027-01-12", S.kemasan, [baris("packaging", 300000)], { invoice_id: I.I2 }),
      terima(P.P4, "2027-01-15", S.sayur, [baris("bahan_baku", 200000)], {
        status_bayar: "tunai",
        dibayar_tunai_dari: { metode: "tunai", rekening: null, tanggal: "2027-01-15" },
      }),
      terima(P.P5, "2027-01-20", S.sayur, [baris("bahan_baku", 400000)]),
      terima(P.P6, "2026-12-28", S.sayur, [baris("bahan_baku", 600000)], { invoice_id: I.I3 }),
      terima(P.P7, "2027-01-22", S.kemasan, [baris("packaging", 50000)], { batal_at: "2027-01-23" }),
      terima(P.P8, "2026-12-20", S.sayur, [baris("bahan_baku", 250000)]),
      terima(P.P9, "2026-12-10", S.kemasan, [baris("packaging", 800000)], { invoice_id: I.I4 }),
      terima(P.P10, "2027-01-18", S.kemasan, [baris("packaging", 120000)], { invoice_id: I.I5 }),
    ],
    invoice_supplier: [
      invoice(I.I1, "INV-SS-001", [P.P1], "2027-01-05", S.sayur, {
        tanggal_invoice: "2027-01-06",
        total: 1150000,
        nilai_barang: 1100000,
        rincian_selisih: { ongkir: 50000, potongan: 0, lainnya: 0, keterangan_lainnya: null },
      }),
      invoice(I.I2, "INV-KJ-007", [P.P2, P.P3], "2027-01-12", S.kemasan, { total: 810000, total_awal: 780000, nilai_barang: 800000 }),
      invoice(I.I3, "INV-SS-000", [P.P6], "2026-12-28", S.sayur, { tanggal_invoice: "2027-01-03", total: 600000, nilai_barang: 600000 }),
      invoice(I.I4, "INV-KJ-005", [P.P9], "2026-12-10", S.kemasan, { total: 800000, nilai_barang: 800000 }),
      invoice(I.I5, null, [P.P10], "2027-01-18", S.kemasan, {
        total: 120000,
        nilai_barang: 120000,
        dibayar_tunai: true,
        dibayar_tunai_dari: { metode: "transfer", rekening: REKENING_BCA, tanggal: "2027-01-18" },
      }),
    ],
    koreksi_invoice_supplier: [
      {
        id: KX1,
        tanggal: "2027-01-25",
        invoice: { id: I.I2, nomor: "INV-KJ-007", tanggal_invoice: "2027-01-12", batal_at: null },
        penerimaan_id: P.P3,
        supplier: S.kemasan,
        po: null,
        url_operasional: urlInv(I.I2),
        total_sebelum: 780000,
        total_sesudah: 810000,
        selisih: 30000,
        alasan: "Ongkos kirim belum ditulis",
        dikoreksi_oleh: "Inge",
        diubah_at: "2027-01-25T02:00:00.000Z",
        batal_at: null,
      },
    ],
    pembayaran_supplier: [
      bayar(B.B1, I.I1, "INV-SS-001", S.sayur, "2027-01-20", 1150000),
      bayar(B.B2, I.I4, "INV-KJ-005", S.kemasan, "2026-12-15", 300000, { metode: "tunai" }),
      bayar(B.B3, I.I4, "INV-KJ-005", S.kemasan, "2027-01-10", 200000),
      bayar(B.B4, I.I2, "INV-KJ-007", S.kemasan, "2027-01-26", 400000),
      bayar(B.B5, I.I2, "INV-KJ-007", S.kemasan, "2027-01-27", 100000, { batal_at: "2027-01-28" }),
    ],
    retur_pembelian: [
      retur(R.R1, "01-Boomboo-Retur-Beli/I/2027", "2027-01-14", S.kemasan, P.P2, { id: I.I2, nomor: "INV-KJ-007" }, [
        { jenis: "packaging", nilai: 50000, nilai_persediaan: 45000 },
      ]),
      retur(R.R2, "02-Boomboo-Retur-Beli/I/2027", "2027-01-21", S.sayur, P.P5, null, [{ jenis: "bahan_baku", nilai: 40000, nilai_persediaan: 42000 }]),
      retur(R.R3, "03-Boomboo-Retur-Beli/I/2027", "2027-01-07", S.sayur, P.P1, { id: I.I1, nomor: "INV-SS-001" }, [
        { jenis: "cleaning", nilai: 10000, nilai_persediaan: 10000 },
      ]),
    ],
    pengembalian_supplier: [
      {
        id: K1,
        invoice: { id: I.I1, nomor: "INV-SS-001", batal_at: null },
        penerimaan_id: P.P1,
        supplier: S.sayur,
        po: null,
        url_operasional: urlInv(I.I1),
        tanggal: "2027-01-28",
        diubah_at: "2027-01-28T05:00:00.000Z",
        batal_at: null,
        jumlah: 10000,
        metode: "transfer",
        rekening_tujuan: REKENING_BCA,
        referensi_transfer: null,
      },
    ],
    nilai_persediaan: [
      opname(O.O0, "2026-12-31", { bahan_baku: 3000000, packaging: 1000000 }),
      opname(O.O1, "2027-01-31", { bahan_baku: 3500000, packaging: 1400000 }),
    ],
    cek_invoice_supplier: [
      { id_invoice: I.I1, nomor_invoice: "INV-SS-001", total_rp: 1150000, dibayar_rp: 1150000, hitungan_rp: 0, sisa_rp: 0, total_retur_rp: 10000, dikembalikan_rp: 10000, harus_dikembalikan_rp: 0, ok: true },
      { id_invoice: I.I2, nomor_invoice: "INV-KJ-007", total_rp: 810000, dibayar_rp: 400000, hitungan_rp: 360000, sisa_rp: 360000, total_retur_rp: 50000, dikembalikan_rp: 0, harus_dikembalikan_rp: 0, ok: true },
      { id_invoice: I.I3, nomor_invoice: "INV-SS-000", total_rp: 600000, dibayar_rp: 0, hitungan_rp: 600000, sisa_rp: 600000, total_retur_rp: 0, dikembalikan_rp: 0, harus_dikembalikan_rp: 0, ok: true },
      { id_invoice: I.I4, nomor_invoice: "INV-KJ-005", total_rp: 800000, dibayar_rp: 500000, hitungan_rp: 300000, sisa_rp: 300000, total_retur_rp: 0, dikembalikan_rp: 0, harus_dikembalikan_rp: 0, ok: true },
    ],
    periode_terkunci: [],
  };
}

function barisHutang(id, nomor, penerimaan_ids, supplier, tanggal, tanggal_invoice, angka, status, umur) {
  return {
    jenis_dokumen: "invoice_supplier",
    id_dokumen: id,
    nomor_invoice: nomor,
    penerimaan_id: penerimaan_ids.at(-1),
    penerimaan_ids,
    po: null,
    supplier,
    tanggal_dokumen: tanggal,
    jatuh_tempo: null,
    total_tagihan_rp: angka.total,
    dibayar_rp: angka.dibayar,
    sisa_rp: angka.sisa,
    umur_hutang: angka.sisa > 0 ? umur : null,
    status,
    url_operasional: urlInv(id),
    total_retur_rp: angka.retur ?? 0,
    dikembalikan_rp: angka.dikembalikan ?? 0,
    harus_dikembalikan_rp: 0,
    dibayar_tunai: false,
    tanggal_invoice,
  };
}

/** Jawaban /hutang: hari ini (1 Maret 2027) atau per 31 Desember 2026. */
export function contohHutang(perTanggal = null) {
  const baris =
    perTanggal === "2026-12-31"
      ? [
          barisHutang(I.I3, "INV-SS-000", [P.P6], S.sayur, "2026-12-28", "2027-01-03", { total: 600000, dibayar: 0, sisa: 600000 }, "belum", "tanpa_jatuh_tempo"),
          barisHutang(I.I4, "INV-KJ-005", [P.P9], S.kemasan, "2026-12-10", "2026-12-10", { total: 800000, dibayar: 300000, sisa: 500000 }, "sebagian", "tanpa_jatuh_tempo"),
        ]
      : [
          barisHutang(I.I1, "INV-SS-001", [P.P1], S.sayur, "2027-01-05", "2027-01-06", { total: 1150000, dibayar: 1150000, sisa: 0, retur: 10000, dikembalikan: 10000 }, "lunas"),
          barisHutang(I.I2, "INV-KJ-007", [P.P2, P.P3], S.kemasan, "2027-01-12", "2027-01-12", { total: 810000, dibayar: 400000, sisa: 360000, retur: 50000 }, "sebagian", "telat_31_60"),
          barisHutang(I.I3, "INV-SS-000", [P.P6], S.sayur, "2026-12-28", "2027-01-03", { total: 600000, dibayar: 0, sisa: 600000 }, "belum", "tanpa_jatuh_tempo"),
          barisHutang(I.I4, "INV-KJ-005", [P.P9], S.kemasan, "2026-12-10", "2026-12-10", { total: 800000, dibayar: 500000, sisa: 300000 }, "sebagian", "tanpa_jatuh_tempo"),
        ];
  const per = new Map();
  for (const b of baris) {
    const s = per.get(b.supplier.id) ?? { supplier: b.supplier, jumlah_dokumen: 0, total_tagihan_rp: 0, dibayar_rp: 0, sisa_rp: 0 };
    s.jumlah_dokumen += 1;
    s.total_tagihan_rp += b.total_tagihan_rp;
    s.dibayar_rp += b.dibayar_rp;
    s.sisa_rp += b.sisa_rp;
    per.set(b.supplier.id, s);
  }
  return {
    generated_at: "2027-03-01T03:00:00.000Z",
    hari_ini_jakarta: "2027-03-01",
    per_tanggal: perTanggal,
    mata_uang: "IDR",
    baris,
    per_supplier: [...per.values()],
    total: {},
    cek: [{ nama: "invoice unik", ok: true }],
    periode_terkunci: [],
  };
}
