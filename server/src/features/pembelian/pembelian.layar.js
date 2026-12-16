// Susunan layar menu Pembelian (tahap D rancangan "Pembelian di EATS", 15 Des 2026): baca-saja dari aplikasi
// Operasional. Fungsi murni: menerima hasil bacaHutang / bacaPembelian, mengembalikan baris siap tampil dengan
// rupiah berupa teks desimal ("1250000.00"). Isian tetap di Operasional.
//
//   Faktur Pembelian dan Umur Hutang       ← /hutang (angka sama persis dengan Tagihan Supplier Operasional)
//   Penerimaan Barang, Pembayaran & Retur  ← /kejadian dalam rentang tanggal
//   Barang Diterima Belum Ditagih          ← /kejadian: Tambah Stok tanpa invoice yang dipilih "ditagih nanti"
import { dariSen } from "../../shared/uang.js";

export const KELOMPOK_UMUR = ["belum_jatuh_tempo", "telat_1_30", "telat_31_60", "telat_lebih_60", "tanpa_jatuh_tempo"];
export const NAMA_JENIS_BARANG = { bahan_baku: "Bahan baku", packaging: "Packaging", cleaning: "Kebersihan", barang_jadi: "Barang jadi" };
const HARI = 24 * 60 * 60 * 1000;

const teks = (sen) => dariSen(sen);
const umurKosong = () => Object.fromEntries(KELOMPOK_UMUR.map((k) => [k, 0n]));
const teksObjek = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, teks(v)]));
const jumlah = (xs, f) => xs.reduce((s, x) => s + f(x), 0n);
const selisihHari = (dari, sampai) => Math.round((Date.parse(`${sampai}T00:00:00Z`) - Date.parse(`${dari}T00:00:00Z`)) / HARI);
const kunciSupplier = (s) => s.id ?? `nama:${s.nama.toLowerCase()}`;
const namaSupplier = (s) => (s.kode ? `${s.kode} · ${s.nama}` : s.nama);

const KOLOM_HUTANG = ["total", "retur", "dibayar", "dikembalikan", "sisa", "harus_dikembalikan"];

/**
 * Faktur Pembelian + Umur Hutang dari /hutang. `cocok` = ringkasan per supplier yang dihitung ulang di sini sama
 * dengan `per_supplier` kiriman Operasional (artinya angka sama dengan halaman Tagihan Supplier).
 */
export function susunHutangLayar(h) {
  const faktur = h.baris
    .map((b) => ({
      id: b.id,
      nomor: b.nomor ?? "Tanpa nomor",
      supplier: namaSupplier(b.supplier),
      po: b.po?.nomor ?? null,
      tanggal_terima: b.tanggal_terima,
      tanggal_invoice: b.tanggal_invoice,
      jatuh_tempo: b.jatuh_tempo,
      ...Object.fromEntries(KOLOM_HUTANG.map((k) => [k, teks(b[k])])),
      umur: b.umur,
      status: b.status,
      dibayar_tunai: b.dibayar_tunai,
      jumlah_penerimaan: b.penerimaan_ids.length,
      url_operasional: b.url_operasional,
    }))
    .sort((a, b) => b.tanggal_invoice.localeCompare(a.tanggal_invoice) || a.nomor.localeCompare(b.nomor));

  const per = new Map();
  const total = { jumlah_dokumen: 0, ...Object.fromEntries(KOLOM_HUTANG.map((k) => [k, 0n])), umur: umurKosong() };
  for (const b of h.baris) {
    const k = kunciSupplier(b.supplier);
    const s = per.get(k) ?? { supplier: namaSupplier(b.supplier), supplier_id: b.supplier.id, jumlah_dokumen: 0, ...Object.fromEntries(KOLOM_HUTANG.map((x) => [x, 0n])), umur: umurKosong() };
    for (const tujuan of [s, total]) {
      tujuan.jumlah_dokumen += 1;
      for (const x of KOLOM_HUTANG) tujuan[x] += b[x];
      if (b.umur && b.sisa > 0n) tujuan.umur[b.umur] += b.sisa;
    }
    per.set(k, s);
  }
  const perSupplier = [...per.values()].sort((a, b) => (b.sisa > a.sisa ? 1 : b.sisa < a.sisa ? -1 : a.supplier.localeCompare(b.supplier)));

  // Dicocokkan dengan ringkasan Operasional: sisa dan jumlah invoice per supplier.
  let cocok = null;
  if (Array.isArray(h.per_supplier)) {
    const op = new Map(h.per_supplier.map((s) => [s?.supplier?.id ?? `nama:${String(s?.supplier?.nama ?? "").toLowerCase()}`, s]));
    cocok =
      op.size === per.size &&
      [...per].every(([k, s]) => {
        const o = op.get(k);
        return o && BigInt(o.sisa_rp ?? -1) * 100n === s.sisa && Number(o.jumlah_dokumen) === s.jumlah_dokumen;
      });
  }

  return {
    diperbarui: h.generated_at,
    hari_ini: h.hari_ini,
    per_tanggal: h.per_tanggal,
    faktur,
    per_supplier: perSupplier.map((s) => ({ ...s, ...Object.fromEntries(KOLOM_HUTANG.map((k) => [k, teks(s[k])])), umur: teksObjek(s.umur) })),
    total: { ...total, ...Object.fromEntries(KOLOM_HUTANG.map((k) => [k, teks(total[k])])), umur: teksObjek(total.umur) },
    cocok_operasional: cocok,
    periode_terkunci: h.periode_terkunci,
  };
}

export const NAMA_STATUS_BAYAR = {
  ditagih: "Sudah ada invoice",
  tunai: "Dibayar tunai",
  belum_ditagih: "Ditagih nanti",
  lama: "Catatan lama (cara bayar belum dipilih)",
};

const asalTeks = (a) => {
  if (!a) return null;
  if (a.metode === "tunai") return "Kas (tunai)";
  return a.rekening ? `${a.rekening.bank} nomor akhir ${a.rekening.nomor_akhir}` : "Transfer";
};
const rekeningTeks = (metode, rek) => (metode === "tunai" ? "Kas (tunai)" : rek ? `${rek.bank} nomor akhir ${rek.nomor_akhir}` : metode === "transfer" ? "Transfer" : "—");

/** Retur yang belum batal per Tambah Stok (sen). */
function returPerPenerimaan(p) {
  const per = new Map();
  for (const r of p.retur) if (!r.batal_at) per.set(r.penerimaan_id, (per.get(r.penerimaan_id) ?? 0n) + r.total);
  return per;
}

/** Penerimaan Barang (setiap Tambah Stok berharga) di [dari, sampai], termasuk yang dihapus (ditandai). */
export function susunPenerimaanLayar(p, { dari, sampai }) {
  const dalam = (t) => t >= dari && t <= sampai;
  const invoicePer = new Map(p.invoice.map((i) => [i.id, i]));
  const baris = p.penerimaan
    .filter((x) => dalam(x.tanggal))
    .map((x) => {
      const inv = x.invoice_id ? invoicePer.get(x.invoice_id) : null;
      const perJenis = {};
      for (const b of x.baris) perJenis[b.jenis] = (perJenis[b.jenis] ?? 0n) + b.total;
      return {
        id: x.id,
        tanggal: x.tanggal,
        supplier: namaSupplier(x.supplier),
        po: x.po?.nomor ?? null,
        total: teks(x.total),
        per_jenis: teksObjek(perJenis),
        jumlah_barang: x.baris.length,
        status_bayar: x.status_bayar ?? "lama",
        invoice_nomor: inv ? (inv.nomor ?? "Tanpa nomor") : null,
        dibayar_dari: asalTeks(x.dibayar_tunai_dari),
        batal: Boolean(x.batal_at),
        url_operasional: x.url_operasional,
      };
    })
    .sort((a, b) => b.tanggal.localeCompare(a.tanggal) || a.supplier.localeCompare(b.supplier));
  const aktif = p.penerimaan.filter((x) => dalam(x.tanggal) && !x.batal_at);
  const perStatus = {};
  for (const x of aktif) perStatus[x.status_bayar ?? "lama"] = (perStatus[x.status_bayar ?? "lama"] ?? 0n) + x.total;
  const perJenis = {};
  for (const x of aktif) for (const b of x.baris) perJenis[b.jenis] = (perJenis[b.jenis] ?? 0n) + b.total;
  return {
    dari,
    sampai,
    baris,
    total: { jumlah: aktif.length, nilai: teks(jumlah(aktif, (x) => x.total)), per_status: teksObjek(perStatus), per_jenis: teksObjek(perJenis) },
  };
}

/**
 * Barang Diterima Belum Ditagih: Tambah Stok tanpa invoice yang dipilih "ditagih nanti" (atau catatan lama tanpa
 * pilihan), belum dihapus. Nilai = total barang − retur. Inilah isi akun Hutang Pembelian Belum Ditagih (210203).
 */
export function susunBelumDitagih(p, { hariIni }) {
  const retur = returPerPenerimaan(p);
  const baris = p.penerimaan
    .filter((x) => !x.batal_at && !x.invoice_id && (x.status_bayar === "belum_ditagih" || x.status_bayar === null))
    .map((x) => {
      const r = retur.get(x.id) ?? 0n;
      return {
        id: x.id,
        tanggal: x.tanggal,
        umur_hari: selisihHari(x.tanggal, hariIni),
        supplier: namaSupplier(x.supplier),
        supplier_kunci: kunciSupplier(x.supplier),
        po: x.po?.nomor ?? null,
        total: teks(x.total),
        retur: teks(r),
        nilai: teks(x.total - r),
        lama: x.status_bayar === null,
        url_operasional: x.url_operasional,
        sen: x.total - r,
      };
    })
    .sort((a, b) => a.tanggal.localeCompare(b.tanggal) || a.supplier.localeCompare(b.supplier));
  const per = new Map();
  for (const b of baris) {
    const s = per.get(b.supplier_kunci) ?? { supplier: b.supplier, jumlah: 0, sen: 0n };
    s.jumlah += 1;
    s.sen += b.sen;
    per.set(b.supplier_kunci, s);
  }
  return {
    hari_ini: hariIni,
    baris: baris.map(({ sen: _s, supplier_kunci: _k, ...b }) => b),
    per_supplier: [...per.values()].sort((a, b) => (b.sen > a.sen ? 1 : b.sen < a.sen ? -1 : 0)).map((s) => ({ supplier: s.supplier, jumlah: s.jumlah, nilai: teks(s.sen) })),
    total: { jumlah: baris.length, nilai: teks(jumlah(baris, (b) => b.sen)), lama: baris.filter((b) => b.lama).length },
  };
}

/** Pembayaran ke supplier, retur pembelian, uang kembali dari supplier, dan koreksi invoice di [dari, sampai]. */
export function susunPembayaranRetur(p, { dari, sampai }) {
  const dalam = (t) => t >= dari && t <= sampai;
  const urut = (a, b) => b.tanggal.localeCompare(a.tanggal) || String(a.nomor ?? "").localeCompare(String(b.nomor ?? ""));
  const pembayaran = p.pembayaran
    .filter((x) => dalam(x.tanggal))
    .map((x) => ({
      id: x.id,
      tanggal: x.tanggal,
      nomor: x.invoice_nomor ?? "Tanpa nomor",
      supplier: namaSupplier(x.supplier),
      jumlah: teks(x.jumlah),
      dari: rekeningTeks(x.metode, x.rekening),
      referensi: x.referensi_transfer,
      batal: Boolean(x.batal_at),
      url_operasional: x.url_operasional,
    }))
    .sort(urut);
  const retur = p.retur
    .filter((x) => dalam(x.tanggal))
    .map((x) => ({
      id: x.id,
      tanggal: x.tanggal,
      nomor: x.nomor,
      invoice_nomor: x.invoice_id ? (x.invoice_nomor ?? "Tanpa nomor") : null,
      supplier: namaSupplier(x.supplier),
      alasan: x.alasan,
      total: teks(x.total),
      nilai_persediaan: x.nilai_persediaan === null ? null : teks(x.nilai_persediaan),
      selisih: x.nilai_persediaan === null ? null : teks(x.total - x.nilai_persediaan),
      batal: Boolean(x.batal_at),
      url_operasional: x.url_operasional,
    }))
    .sort(urut);
  const pengembalian = p.pengembalian
    .filter((x) => dalam(x.tanggal))
    .map((x) => ({
      id: x.id,
      tanggal: x.tanggal,
      nomor: x.invoice_nomor ?? "Tanpa nomor",
      supplier: namaSupplier(x.supplier),
      jumlah: teks(x.jumlah),
      ke: rekeningTeks(x.metode, x.rekening),
      batal: Boolean(x.batal_at),
      url_operasional: x.url_operasional,
    }))
    .sort(urut);
  const koreksi = p.koreksi
    .filter((x) => dalam(x.tanggal))
    .map((x) => ({
      id: x.id,
      tanggal: x.tanggal,
      nomor: x.invoice_nomor ?? "Tanpa nomor",
      supplier: namaSupplier(x.supplier),
      sebelum: teks(x.total_sebelum),
      sesudah: teks(x.total_sesudah),
      selisih: teks(x.selisih),
      alasan: x.alasan,
      oleh: x.dikoreksi_oleh,
      batal: Boolean(x.batal_at),
      url_operasional: x.url_operasional,
    }))
    .sort(urut);
  const aktif = (xs, f) => teks(jumlah(xs.filter((x) => !x.batal_at && dalam(x.tanggal)), f));
  return {
    dari,
    sampai,
    pembayaran,
    retur,
    pengembalian,
    koreksi,
    total: {
      pembayaran: aktif(p.pembayaran, (x) => x.jumlah),
      retur: aktif(p.retur, (x) => x.total),
      pengembalian: aktif(p.pengembalian, (x) => x.jumlah),
      koreksi: aktif(p.koreksi, (x) => x.selisih),
    },
  };
}
