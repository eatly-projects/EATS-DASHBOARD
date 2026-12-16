// Server tiruan aplikasi Operasional untuk tes dan pengecekan di browser lokal. Bentuk jawabannya
// menyalin kontrak C:\projects\boomboo-operations\docs\INTEGRASI-EAATS.md bagian 2–6 (§89 piutang) dan
// bagian 9 (§93/§94 kejadian). Tes tidak pernah memanggil Operasional sungguhan.
//
// Dijalankan langsung: node test/operasional-tiruan.js <port>
//   → menyala dengan contohPiutang(), contohKejadian(), dan kunci "kunci-uji" sampai prosesnya dimatikan.
import http from "node:http";
import { pathToFileURL } from "node:url";

const DASAR = "https://boomboo-operations.vercel.app/pesanan-klien";

function dokumen(isi) {
  return {
    jenis_dokumen: "co",
    nomor_po_klien: null,
    brands: ["Boomboo"],
    total_retur_rp: 0,
    dikembalikan_rp: 0,
    harus_dikembalikan_rp: 0,
    ...isi,
  };
}

const NOL_UMUR = () => ({ belum_jatuh_tempo: 0, telat_1_30: 0, telat_31_60: 0, telat_lebih_60: 0, tanpa_jatuh_tempo: 0 });
const KOLOM_UANG = ["total_tagihan_rp", "total_retur_rp", "dibayar_rp", "dikembalikan_rp", "sisa_rp", "harus_dikembalikan_rp"];

/** Ringkasan per customer dan total yang konsisten dengan baris (kontrak bagian 5). */
export function ringkas(baris) {
  const peta = new Map();
  for (const b of baris) {
    const kunci = b.customer.id ?? `nama:${b.customer.nama.toLowerCase()}`;
    if (!peta.has(kunci)) peta.set(kunci, { customer: b.customer, jumlah_dokumen: 0, ...Object.fromEntries(KOLOM_UANG.map((k) => [k, 0])), sisa_per_umur: NOL_UMUR() });
    const c = peta.get(kunci);
    c.jumlah_dokumen += 1;
    for (const k of KOLOM_UANG) c[k] += b[k];
    if (b.umur_piutang) c.sisa_per_umur[b.umur_piutang] += b.sisa_rp;
  }
  const per_customer = [...peta.values()].sort((a, b) => b.sisa_rp - a.sisa_rp);
  const total = { jumlah_customer: per_customer.length, jumlah_dokumen: baris.length, ...Object.fromEntries(KOLOM_UANG.map((k) => [k, 0])), sisa_per_umur: NOL_UMUR() };
  for (const c of per_customer) {
    for (const k of KOLOM_UANG) total[k] += c[k];
    for (const u of Object.keys(total.sisa_per_umur)) total.sisa_per_umur[u] += c.sisa_per_umur[u];
  }
  return { per_customer, total };
}

/** Data §89 contoh: 4 dokumen, semua cek lolos. `override` menimpa kolom tingkat atas. */
export function contohPiutang(override = {}) {
  const c1 = { id: "11111111-1111-4111-8111-111111111111", kode: "C-0001", nama: "PT Maju Rasa", telepon: "080000000001" };
  const c2 = { id: "22222222-2222-4222-8222-222222222222", kode: "C-0002", nama: "Resto Sederhana", telepon: "080000000002" };
  const baris = [
    dokumen({
      id_dokumen: "aaaaaaaa-0000-4000-8000-000000000001",
      nomor_dokumen: "03/boomboo/XI/2026",
      customer: c1,
      segmen: "maklon",
      tanggal_dokumen: "2026-11-02",
      jatuh_tempo: null,
      total_tagihan_rp: 1000000,
      dibayar_rp: 400000,
      sisa_rp: 600000,
      umur_piutang: "tanpa_jatuh_tempo",
      status: "sebagian",
      url_operasional: `${DASAR}/co/aaaaaaaa-0000-4000-8000-000000000001?tab=co`,
    }),
    dokumen({
      jenis_dokumen: "invoice_po",
      id_dokumen: "bbbbbbbb-0000-4000-8000-000000000002",
      nomor_dokumen: "01-Boomboo-PO/XI/2026",
      nomor_po_klien: "PO-KLIEN-77",
      customer: c1,
      segmen: "horeca",
      tanggal_dokumen: "2026-10-27",
      jatuh_tempo: "2026-11-10",
      total_tagihan_rp: 2500000,
      dibayar_rp: 0,
      sisa_rp: 2500000,
      umur_piutang: "telat_1_30",
      status: "belum",
      url_operasional: `${DASAR}/po/cccccccc-0000-4000-8000-000000000002?tab=po`,
    }),
    dokumen({
      jenis_dokumen: "invoice_po",
      id_dokumen: "bbbbbbbb-0000-4000-8000-000000000003",
      nomor_dokumen: "02-Boomboo-PO/XI/2026",
      nomor_po_klien: "PO-RS-1",
      customer: c2,
      segmen: "retail",
      tanggal_dokumen: "2026-11-03",
      jatuh_tempo: "2026-12-03",
      total_tagihan_rp: 500000,
      dibayar_rp: 500000,
      sisa_rp: 0,
      umur_piutang: null,
      status: "lunas",
      url_operasional: `${DASAR}/po/cccccccc-0000-4000-8000-000000000003?tab=po`,
    }),
    dokumen({
      id_dokumen: "aaaaaaaa-0000-4000-8000-000000000004",
      nomor_dokumen: "01/boomboo/X/2026",
      customer: { id: null, kode: null, nama: "Toko Lama", telepon: null },
      segmen: null,
      tanggal_dokumen: "2026-10-28",
      jatuh_tempo: null,
      total_tagihan_rp: 300000,
      total_retur_rp: 150000,
      dibayar_rp: 300000,
      sisa_rp: 0,
      harus_dikembalikan_rp: 150000,
      umur_piutang: null,
      status: "harus_dikembalikan",
      url_operasional: `${DASAR}/co/aaaaaaaa-0000-4000-8000-000000000004?tab=co`,
    }),
  ];
  const isi = {
    generated_at: "2026-11-25T03:00:00.000Z",
    hari_ini_jakarta: "2026-11-25",
    per_tanggal: null,
    mata_uang: "IDR",
    baris,
    cek: [
      { nama: "setiap dokumen muncul satu kali", ok: true },
      { nama: "jumlah uang baris = per customer = total", ok: true },
    ],
    ...override,
  };
  return { ...isi, ...ringkas(isi.baris), ...override };
}

/** contohPiutang dengan kolom §105 (kontrak bagian 17): invoice CO, invoice gabungan dua PO, invoice tanpa CO. */
export function contohPiutang105() {
  const d = contohPiutang();
  const [co1, po1, po2, co4] = d.baris;
  Object.assign(co1, {
    brands: ["Hangry"],
    tanggal_invoice: "2026-11-04",
    nomor_invoice: "01-Hangry/XI/2026",
    jatuh_tempo: "2026-11-11",
    invoice: [
      { nomor: "01-Hangry/XI/2026", tanggal: "2026-11-04", jatuh_tempo: "2026-11-11", hardcopy_dikirim_at: "2026-11-05" },
      { nomor: "02-Hangry/XI/2026", tanggal: "2026-11-06", jatuh_tempo: "2026-11-13", hardcopy_dikirim_at: null },
    ],
    hardcopy_dikirim_at: null,
    pembayaran: [
      { tanggal: "2026-11-10", jumlah_rp: 300000, metode: "transfer", rekening: { id: "r1", bank: "BCA", nomor_akhir: "8811" } },
      { tanggal: "2026-11-12", jumlah_rp: 100000, metode: "tunai", rekening: null },
    ],
    po_klien: [],
    url_terkait: [{ label: "Confirmation Order", url: `${DASAR}/co/aaaaaaaa-0000-4000-8000-000000000001?tab=co` }],
  });
  Object.assign(po1, {
    tanggal_invoice: "2026-10-27",
    nomor_invoice: "01-Boomboo-PO/XI/2026",
    invoice: [{ nomor: "01-Boomboo-PO/XI/2026", tanggal: "2026-10-27", jatuh_tempo: "2026-11-10", hardcopy_dikirim_at: "2026-10-28" }],
    hardcopy_dikirim_at: "2026-10-28",
    pembayaran: [],
    po_klien: [
      { id: "p1", nomor: "PO-KLIEN-77" },
      { id: "p2", nomor: "PO-KLIEN-78" },
    ],
    url_terkait: [
      { label: "PO PO-KLIEN-77", url: "https://boomboo-operations.vercel.app/pesanan-klien/po/p1?tab=po" },
      { label: "PO PO-KLIEN-78", url: "http://bukan-https.contoh/po/p2" },
    ],
  });
  for (const x of [po2, co4]) {
    Object.assign(x, {
      tanggal_invoice: x.tanggal_dokumen,
      nomor_invoice: x.nomor_dokumen,
      invoice: [],
      hardcopy_dikirim_at: "2026-11-20",
      pembayaran: [{ tanggal: "2026-11-20", jumlah_rp: Number(x.dibayar_rp), metode: null, rekening: null }],
      po_klien: [],
      url_terkait: [],
    });
  }
  d.invoice_tanpa_co = [
    {
      jenis_dokumen: "invoice_tanpa_co",
      id_dokumen: "dddddddd-0000-4000-8000-000000000005",
      nomor_dokumen: "05-Boomboo/XI/2026",
      nomor_po_klien: null,
      customer: { id: null, kode: null, nama: "Pembeli Langsung", telepon: null },
      segmen: "retail",
      brands: ["Boomboo"],
      tanggal_dokumen: "2026-11-21",
      jatuh_tempo: "2026-11-28",
      total_tagihan_rp: 200000,
      total_retur_rp: 0,
      dibayar_rp: 200000,
      dikembalikan_rp: 0,
      sisa_rp: 0,
      harus_dikembalikan_rp: 0,
      umur_piutang: null,
      status: "lunas",
      url_operasional: "https://boomboo-operations.vercel.app/invoice-tanpa-co/dddddddd",
      tanggal_invoice: "2026-11-21",
      nomor_invoice: "05-Boomboo/XI/2026",
      invoice: [],
      hardcopy_dikirim_at: null,
      pembayaran: [{ tanggal: "2026-11-21", jumlah_rp: 200000, metode: "transfer", rekening: { id: "r2", bank: "Mandiri", nomor_akhir: "1234" } }],
      po_klien: [],
      url_terkait: [],
    },
  ];
  return d;
}

// ── Kejadian §93/§94 (kontrak bagian 9) ──────────────────────────────────────
export const CUSTOMER = {
  c1: { id: "11111111-1111-4111-8111-111111111111", kode: "C-0001", nama: "PT Maju Rasa" },
  c2: { id: "22222222-2222-4222-8222-222222222222", kode: "C-0002", nama: "Resto Sederhana" },
};
export const REKENING_BCA = { id: "99999999-0000-4000-8000-000000000001", bank: "BCA", nomor_akhir: "1234" };
const uid = (awal, n) => `${awal}-0000-4000-8000-${String(n).padStart(12, "0")}`;
const DIUBAH = "2026-11-30T01:00:00.000Z";

/** Dokumen contoh. Kunci = nama pendek yang dipakai tes. */
export const DOKUMEN = {
  d1: { jenis: "co", id: uid("dd000000", 1), nomor: "01/boomboo/I/2027", customer: CUSTOMER.c1, segmen: "maklon", tanggal: "2027-01-05", batal_at: null },
  d2: { jenis: "invoice_po", id: uid("dd000000", 2), nomor: "01-Boomboo-PO/I/2027", customer: CUSTOMER.c2, segmen: "horeca", tanggal: "2027-01-20", batal_at: null },
  d3: { jenis: "co", id: uid("dd000000", 3), nomor: "09/boomboo/XII/2026", customer: CUSTOMER.c1, segmen: "retail", tanggal: "2026-12-20", batal_at: null },
  d4: { jenis: "co", id: uid("dd000000", 4), nomor: "02/boomboo/I/2027", customer: CUSTOMER.c1, segmen: null, tanggal: "2027-01-25", batal_at: "2027-01-28" },
  d5: { jenis: "co", id: uid("dd000000", 5), nomor: "03/boomboo/II/2027", customer: CUSTOMER.c1, segmen: "maklon", tanggal: "2027-02-08", batal_at: null },
  d6: { jenis: "co", id: uid("dd000000", 6), nomor: "04/boomboo/II/2027", customer: CUSTOMER.c2, segmen: "retail", tanggal: "2027-02-12", batal_at: "2027-02-13" },
  d8: { jenis: "co", id: uid("dd000000", 8), nomor: "05/boomboo/XI/2026", customer: CUSTOMER.c1, segmen: "maklon", tanggal: "2026-11-10", batal_at: null },
  d9: { jenis: "invoice_po", id: uid("dd000000", 9), nomor: "03-Boomboo-PO/XII/2026", customer: CUSTOMER.c2, segmen: "horeca", tanggal: "2026-12-05", batal_at: null },
};

const urlDok = (d) => `${DASAR}/${d.jenis === "co" ? "co" : "po"}/${d.id}?tab=${d.jenis === "co" ? "co" : "po"}`;
const umum = (d, isi) => ({
  dokumen: { jenis: d.jenis, id: d.id, nomor: d.nomor, nomor_po_klien: null, batal_at: d.batal_at },
  url_operasional: urlDok(d),
  customer: d.customer,
  segmen: d.segmen,
  brands: ["Boomboo"],
  diubah_at: DIUBAH,
  ...isi,
});

function tagihan(d, { nilai_barang, diskon = 0, biaya_tambahan = [] }) {
  const total = nilai_barang - diskon + biaya_tambahan.reduce((s, b) => s + b.nilai, 0);
  return umum(d, { id: d.id, nomor: d.nomor, tanggal: d.tanggal, batal_at: d.batal_at, jenis_dokumen: d.jenis, nilai_barang, diskon, biaya_tambahan, total });
}
const retur = (d, id, nomor, tanggal, nilai, batal_at = null) => umum(d, { id, nomor, tanggal, nilai, batal_at });
function pembayaran(d, id, tanggal, jumlah, { metode = "transfer", rekening = REKENING_BCA, status = "dikonfirmasi", pasangan_id = null, referensi_transfer = null } = {}) {
  return umum(d, {
    id,
    nomor: d.nomor,
    tanggal,
    jumlah,
    metode,
    rekening_tujuan: metode === "transfer" ? rekening : null,
    referensi_transfer,
    status,
    dikonfirmasi_at: status === "dikonfirmasi" ? `${tanggal}T03:00:00.000Z` : null,
    pasangan_id,
  });
}
function pengembalian(d, id, tanggal, jumlah, { metode = "transfer", rekening = REKENING_BCA, batal_at = null, pasangan_id = null } = {}) {
  return umum(d, { id, nomor: d.nomor, tanggal, jumlah, metode, rekening_asal: metode === "transfer" ? rekening : null, batal_at, pasangan_id });
}

/** Id kejadian contoh, supaya tes bisa menghapus atau mengubah satu kejadian. */
export const ID = {
  bayarD1: uid("ee000000", 1), buktiMenungguD1: uid("ee000000", 2), bayarTunaiD2: uid("ee000000", 3), bayarD3: uid("ee000000", 4),
  bayarD4: uid("ee000000", 5), pindahKeD5: uid("ee000000", 6), bayarD8: uid("ee000000", 7),
  pindahDariD4: uid("ab000000", 1), kembaliD1: uid("ab000000", 2),
  returD2: uid("ff000000", 1), returBatalD5: uid("ff000000", 2), returD1: uid("ff000000", 3), returD9: uid("ff000000", 4),
  invTanpaCoJan: uid("ac000000", 1), invTanpaCoNov: uid("ac000000", 2),
};

/** Pembayaran invoice tanpa CO (kontrak bagian 15, §100): uang masuk + penjualan, bukan piutang. */
function bayarTanpaCo(id, invoiceId, nomor, customer, tanggal, jumlah, { metode = "transfer" } = {}) {
  return {
    id,
    nomor,
    dokumen: { jenis: "invoice_tanpa_co", id: invoiceId, nomor, nomor_po_klien: null, batal_at: null },
    url_operasional: `https://boomboo-operations.vercel.app/rekap-invoice/invoice/${invoiceId}`,
    customer,
    segmen: null,
    brands: [],
    tanggal,
    diubah_at: DIUBAH,
    batal_at: null,
    jumlah,
    metode,
    rekening_tujuan: metode === "transfer" ? REKENING_BCA : null,
    referensi_transfer: null,
    status: "dikonfirmasi",
    dikonfirmasi_at: `${tanggal}T03:00:00.000Z`,
  };
}

/** cek_dokumen (kontrak 9.7) dihitung dari semua kejadian, satu baris per dokumen yang tidak batal. */
export function hitungCekDokumen(k) {
  const jumlah = (daftar, id, syarat) => daftar.filter((x) => x.dokumen.id === id && syarat(x)).reduce((s, x) => s + (x.nilai ?? x.jumlah), 0);
  return k.tagihan
    .filter((t) => !t.batal_at)
    .map((t) => {
      const retur_rp = jumlah(k.retur, t.id, (r) => !r.batal_at);
      const dibayar_rp = jumlah(k.pembayaran, t.id, (p) => p.status === "dikonfirmasi");
      const dikembalikan_rp = jumlah(k.pengembalian, t.id, (p) => !p.batal_at);
      const hitungan_rp = t.total - retur_rp - (dibayar_rp - dikembalikan_rp);
      return {
        jenis_dokumen: t.jenis_dokumen,
        id_dokumen: t.id,
        nomor_dokumen: t.nomor,
        tagihan_rp: t.total,
        retur_rp,
        dibayar_rp,
        dikembalikan_rp,
        hitungan_rp,
        sisa_rp: Math.max(hitungan_rp, 0),
        harus_dikembalikan_rp: Math.max(-hitungan_rp, 0),
        ok: true,
      };
    });
}

/**
 * Data kejadian penuh (semua tanggal) yang konsisten: Januari–Februari 2027 dan November–Desember 2026.
 * `ubah(k)` (opsional) mengubah daftar sebelum cek_dokumen dihitung; `override` menimpa kolom tingkat atas.
 */
export function contohKejadian({ ubah = null, ...override } = {}) {
  const D = DOKUMEN;
  const k = {
    generated_at: "2027-03-01T03:00:00.000Z",
    hari_ini_jakarta: "2027-03-01",
    mata_uang: "IDR",
    tagihan: [
      tagihan(D.d1, {
        nilai_barang: 1000000,
        diskon: 50000,
        biaya_tambahan: [
          { kode: "ongkir", nama: "Ongkos kirim Paxel", nilai: 150000 },
          { kode: "lainnya", nama: "Biaya kemasan", nilai: 50000 },
        ],
      }),
      tagihan(D.d2, { nilai_barang: 2000000 }),
      tagihan(D.d3, { nilai_barang: 500000 }),
      tagihan(D.d4, { nilai_barang: 400000 }),
      tagihan(D.d5, { nilai_barang: 900000 }),
      tagihan(D.d6, { nilai_barang: 250000 }),
      tagihan(D.d8, { nilai_barang: 800000, biaya_tambahan: [{ kode: "ongkir", nama: "Ongkir", nilai: 50000 }] }),
      tagihan(D.d9, { nilai_barang: 1200000 }),
    ],
    retur: [
      retur(D.d2, ID.returD2, "NR-01/II/2027", "2027-02-03", 300000),
      retur(D.d5, ID.returBatalD5, "NR-02/II/2027", "2027-02-15", 100000, "2027-02-16"),
      retur(D.d1, ID.returD1, "NR-03/I/2027", "2027-01-12", 100000),
      retur(D.d9, ID.returD9, "NR-04/XII/2026", "2026-12-10", 200000),
    ],
    pembayaran: [
      pembayaran(D.d1, ID.bayarD1, "2027-01-10", 1150000, { referensi_transfer: "TRX-1" }),
      pembayaran(D.d1, ID.buktiMenungguD1, "2027-01-11", 100000, { status: "menunggu" }),
      pembayaran(D.d2, ID.bayarTunaiD2, "2027-02-05", 700000, { metode: "tunai" }),
      pembayaran(D.d3, ID.bayarD3, "2027-01-15", 500000, { metode: null }),
      pembayaran(D.d4, ID.bayarD4, "2027-01-26", 400000),
      pembayaran(D.d5, ID.pindahKeD5, "2027-02-10", 400000, { metode: "pindah_dokumen", pasangan_id: ID.pindahDariD4 }),
      pembayaran(D.d8, ID.bayarD8, "2026-11-20", 850000),
    ],
    pengembalian: [
      pengembalian(D.d4, ID.pindahDariD4, "2027-02-10", 400000, { metode: "pindah_dokumen", pasangan_id: ID.pindahKeD5 }),
      pengembalian(D.d1, ID.kembaliD1, "2027-01-14", 100000),
    ],
    pembayaran_invoice_tanpa_co: [
      bayarTanpaCo(ID.invTanpaCoJan, uid("ad000000", 1), "01-Boomboo-INV/I/2027", CUSTOMER.c2, "2027-01-18", 250000),
      bayarTanpaCo(ID.invTanpaCoNov, uid("ad000000", 2), "01-Boomboo-INV/XI/2026", CUSTOMER.c1, "2026-11-25", 120000, { metode: "tunai" }),
    ],
    cek: [
      { nama: "id unik", ok: true },
      { nama: "pindah dokumen", ok: true },
      { nama: "invoice tanpa CO: hanya pembayaran yang sudah dikonfirmasi, id unik, rupiah bilangan bulat", ok: true },
    ],
  };
  if (ubah) ubah(k);
  return { ...k, perubahan: null, cek_dokumen: hitungCekDokumen(k), ...override };
}

/** Jawaban /kejadian untuk satu rentang: hanya kejadian bertanggal di [dari, sampai]. */
function saringKejadian(penuh, { dari, sampai }) {
  const dalam = (x) => x.tanggal >= dari && x.tanggal <= sampai;
  const isi = { ...penuh, dari, sampai, diubah_sejak: null };
  const tersentuh = new Set();
  // Daftar yang tidak ada dibiarkan tidak ada, supaya tes bisa mengirim bentuk yang salah.
  for (const daftar of ["tagihan", "retur", "pembayaran", "pengembalian", "pembayaran_invoice_tanpa_co"]) {
    if (!Array.isArray(penuh[daftar])) continue;
    isi[daftar] = penuh[daftar].filter(dalam);
    for (const x of isi[daftar]) tersentuh.add(x.dokumen?.id ?? x.id);
  }
  if (Array.isArray(penuh.cek_dokumen)) isi.cek_dokumen = penuh.cek_dokumen.filter((c) => tersentuh.has(c.id_dokumen));
  // Pembelian (kontrak 12): sama, disaring menurut `tanggal` setiap baris. Invoice supplier memakai tanggal
  // barang diterima (`tanggal`), bukan tanggal_invoice, sama dengan Operasional.
  const invoiceTersentuh = new Set();
  for (const daftar of ["penerimaan_barang", "invoice_supplier", "koreksi_invoice_supplier", "pembayaran_supplier", "retur_pembelian", "pengembalian_supplier", "nilai_persediaan"]) {
    if (!Array.isArray(penuh[daftar])) continue;
    isi[daftar] = penuh[daftar].filter(dalam);
    for (const x of isi[daftar]) {
      const idInvoice = daftar === "invoice_supplier" ? x.id : (x.invoice?.id ?? x.invoice_id);
      if (idInvoice) invoiceTersentuh.add(idInvoice);
    }
  }
  if (Array.isArray(penuh.cek_invoice_supplier)) isi.cek_invoice_supplier = penuh.cek_invoice_supplier.filter((c) => invoiceTersentuh.has(c.id_invoice));
  return isi;
}

/**
 * Menyalakan tiruan di 127.0.0.1 port acak (atau `port`).
 * Opsi: status (bawaan 200), isi (data §89), kejadian (data penuh /kejadian, disaring per rentang),
 * hutang (fungsi per_tanggal → isi /hutang),
 * tunda (ms sebelum menjawab), mentah (teks jawaban apa adanya), kunci (kalau diisi, header X-Api-Key
 * lain dijawab 401 seperti Operasional). `permintaan` mencatat setiap { jalur, query } yang diterima.
 */
export async function mulaiTiruan(opsiAwal = {}, port = 0) {
  let opsi = { status: 200, isi: contohPiutang(), kejadian: contohKejadian(), tunda: 0, mentah: null, kunci: null, ...opsiAwal };
  const kunciDiterima = [];
  const permintaan = [];
  const server = http.createServer((req, res) => {
    const kirim = () => {
      const alamat = new URL(req.url, "http://tiruan");
      const jenis = { "/api/eaats/piutang": "piutang", "/api/eaats/kejadian": "kejadian", "/api/eaats/hutang": "hutang" }[alamat.pathname];
      if (req.method !== "GET" || !jenis) {
        res.writeHead(404, { "content-type": "application/json" });
        return res.end(JSON.stringify({ ok: false, error: "Tidak ada." }));
      }
      const query = Object.fromEntries(alamat.searchParams);
      permintaan.push({ jalur: alamat.pathname, query });
      const kunci = req.headers["x-api-key"];
      kunciDiterima.push(kunci);
      if (opsi.kunci && kunci !== opsi.kunci) {
        res.writeHead(401, { "content-type": "application/json" });
        return res.end(JSON.stringify({ ok: false, error: "Kunci Eaats salah atau tidak dikirim." }));
      }
      if (opsi.mentah !== null) {
        res.writeHead(opsi.status, { "content-type": "text/html" });
        return res.end(opsi.mentah);
      }
      const data =
        jenis === "piutang"
          ? opsi.isi
          : jenis === "hutang"
            ? (opsi.hutang ?? (() => ({ baris: [], per_supplier: [], cek: [], periode_terkunci: [] })))(query.per_tanggal ?? null)
            : saringKejadian(opsi.kejadian, query);
      res.writeHead(opsi.status, { "content-type": "application/json", "cache-control": "no-store" });
      const pesan = { 401: "Kunci Eaats salah atau tidak dikirim.", 503: "Kunci Eaats belum diatur" }[opsi.status] ?? "galat";
      res.end(JSON.stringify(opsi.status < 400 ? { ok: true, data } : { ok: false, error: pesan }));
    };
    if (opsi.tunda) setTimeout(kirim, opsi.tunda);
    else kirim();
  });
  await new Promise((selesai) => server.listen(port, "127.0.0.1", selesai));
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    kunciDiterima,
    permintaan,
    ubah: (baru) => {
      opsi = { ...opsi, ...baru };
    },
    tutup: () =>
      new Promise((selesai) => {
        server.close(() => selesai());
        server.closeAllConnections();
      }),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.argv[2]) || 4921;
  const t = await mulaiTiruan({ kunci: "kunci-uji" }, port);
  console.log(`Tiruan Operasional menyala di ${t.url} (kunci: kunci-uji). Matikan dengan Ctrl+C.`);
}
