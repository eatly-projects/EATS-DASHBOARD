// Membaca data pembelian dari aplikasi Operasional (kontrak INTEGRASI-EAATS.md bagian 11 dan 12, termasuk
// tambahan T417 retur pembelian dan T449 "Pembelian di EATS" tahap B + C) menjadi bentuk siap pakai.
// Semua rupiah diubah ke sen (BigInt) di sini. Fungsi murni: tidak membaca database, tidak memanggil jaringan.
//
// Isi yang tidak sesuai kontrak ditolak utuh (502), sama dengan pembaca kejadian penjualan (kejadian.baca.js).
// Daftar pembelian yang tidak dikirim (Operasional lama) dianggap kosong; kolom T449 yang tidak dikirim diberi
// nilai bawaan yang sama dengan aturan kontrak bagian 12.8 (mis. tanggal_invoice = tanggal barang diterima).
import { AppError } from "../../shared/http.js";
import { tanggalSah } from "../../shared/tanggal.js";

/** Jenis barang untuk akun EATS (kontrak 12.8). */
export const JENIS_BARANG = ["bahan_baku", "packaging", "cleaning", "barang_jadi"];
/** Kategori Stok Gudang → jenis barang, untuk data sebelum T449 yang belum mengirim `jenis_barang`. */
export const JENIS_DARI_KATEGORI = {
  bahan_masakan: "bahan_baku",
  packaging: "packaging",
  cleaning: "cleaning",
  produk_fg: "barang_jadi",
  fg_over: "barang_jadi",
  retain: "barang_jadi",
};
export const STATUS_BAYAR = ["ditagih", "tunai", "belum_ditagih"];
const METODE = ["transfer", "tunai"];
const KELOMPOK_UMUR = ["belum_jatuh_tempo", "telat_1_30", "telat_31_60", "telat_lebih_60", "tanpa_jatuh_tempo"];
const STATUS_HUTANG = ["belum", "sebagian", "lunas", "harus_dikembalikan"];

const tidakDikenali = () => new AppError(502, "OPERASIONAL_TIDAK_DIKENALI", "Isi data pembelian dari Operasional tidak bisa dibaca.");
function wajib(syarat) {
  if (!syarat) throw tidakDikenali();
}
const objek = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const teksIsi = (v) => typeof v === "string" && v.trim() !== "";
const teksAtauNull = (v) => (teksIsi(v) ? v : null);
const POLA_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function uuid(v) {
  wajib(typeof v === "string" && POLA_UUID.test(v));
  return v.toLowerCase();
}
const uuidAtauNull = (v) => (v === null || v === undefined ? null : uuid(v));
function tanggal(v) {
  wajib(typeof v === "string" && tanggalSah(v));
  return v;
}
const tanggalAtauNull = (v) => (v === null || v === undefined ? null : tanggal(v));
/** Rupiah bulat ≥ 0 → sen. */
function rupiah(v) {
  wajib(Number.isInteger(v) && v >= 0);
  return BigInt(v) * 100n;
}
const rupiahAtauNull = (v) => (v === null || v === undefined ? null : rupiah(v));
/** Rupiah bulat boleh minus → sen. */
function rupiahBertanda(v) {
  wajib(Number.isInteger(v));
  return BigInt(v) * 100n;
}
function daftar(data, kunci) {
  const v = data[kunci];
  wajib(v === undefined || v === null || Array.isArray(v));
  return v ?? [];
}
const url = (v) => (typeof v === "string" && v.startsWith("https://") ? v : null);

function supplier(s) {
  wajib(s === null || s === undefined || objek(s));
  return { id: s?.id ?? null, kode: s?.kode ?? null, nama: teksIsi(s?.nama) ? s.nama.trim() : "Tanpa nama supplier" };
}
function po(p) {
  if (p === null || p === undefined) return null;
  wajib(objek(p));
  return { id: p.id ?? null, nomor: teksAtauNull(p.nomor) };
}
function rekening(r, peta) {
  if (r === null || r === undefined) return null;
  wajib(objek(r));
  const hasil = { id: uuid(r.id), bank: String(r.bank ?? ""), nomor_akhir: String(r.nomor_akhir ?? "") };
  peta.set(hasil.id, { bank: hasil.bank, nomor_akhir: hasil.nomor_akhir });
  return hasil;
}
/** Asal uang pembelian tunai (kontrak 12.8 `dibayar_tunai_dari`). */
function asalUang(a, peta) {
  if (a === null || a === undefined) return null;
  wajib(objek(a) && METODE.includes(a.metode));
  return { metode: a.metode, rekening: rekening(a.rekening, peta), tanggal: tanggalAtauNull(a.tanggal) };
}
function metode(v) {
  wajib(v === null || v === undefined || METODE.includes(v));
  return v ?? null;
}
function jenisBaris(b) {
  if (b.jenis_barang !== undefined && b.jenis_barang !== null) {
    wajib(JENIS_BARANG.includes(b.jenis_barang));
    return b.jenis_barang;
  }
  const jenis = JENIS_DARI_KATEGORI[b.kategori];
  wajib(jenis);
  return jenis;
}
const jumlahSen = (xs, f) => xs.reduce((s, x) => s + f(x), 0n);
/** Nilai per jenis barang: { bahan_baku, packaging, cleaning, barang_jadi } dalam sen. */
export const perJenisKosong = () => Object.fromEntries(JENIS_BARANG.map((j) => [j, 0n]));

function bacaPenerimaan(x, peta) {
  wajib(objek(x) && Array.isArray(x.baris));
  const baris = x.baris.map((b) => {
    wajib(objek(b));
    return {
      nama: String(b.nama ?? ""),
      kategori: b.kategori ?? null,
      jenis: jenisBaris(b),
      jumlah: Number(b.jumlah ?? 0),
      satuan: String(b.satuan ?? ""),
      total: rupiah(b.total),
    };
  });
  const total = rupiah(x.total);
  wajib(total === jumlahSen(baris, (b) => b.total));
  const invoiceId = uuidAtauNull(x.invoice_id);
  wajib(x.status_bayar === undefined || x.status_bayar === null || STATUS_BAYAR.includes(x.status_bayar));
  const statusBayar = x.status_bayar === undefined ? (invoiceId ? "ditagih" : null) : x.status_bayar;
  return {
    id: uuid(x.id),
    tanggal: tanggal(x.tanggal),
    supplier: supplier(x.supplier),
    po: po(x.po),
    invoice_id: invoiceId,
    total,
    baris,
    status_bayar: statusBayar,
    dibayar_tunai_dari: statusBayar === "tunai" ? asalUang(x.dibayar_tunai_dari, peta) : null,
    batal_at: tanggalAtauNull(x.batal_at),
    url_operasional: url(x.url_operasional),
  };
}

function bacaRincian(r) {
  if (r === null || r === undefined) return null;
  wajib(objek(r));
  return {
    ongkir: rupiah(r.ongkir ?? 0),
    potongan: rupiah(r.potongan ?? 0),
    lainnya: rupiahBertanda(r.lainnya ?? 0),
    keterangan_lainnya: teksAtauNull(r.keterangan_lainnya),
  };
}

function bacaInvoice(x, peta) {
  wajib(objek(x));
  const total = rupiah(x.total);
  const penerimaanId = uuid(x.penerimaan_id);
  wajib(x.penerimaan_ids === undefined || x.penerimaan_ids === null || Array.isArray(x.penerimaan_ids));
  const tanggalTerima = tanggal(x.tanggal);
  const dibayarTunai = x.dibayar_tunai === true;
  const hasil = {
    id: uuid(x.id),
    nomor: teksAtauNull(x.nomor),
    penerimaan_id: penerimaanId,
    penerimaan_ids: (x.penerimaan_ids ?? [penerimaanId]).map(uuid),
    tanggal: tanggalTerima,
    tanggal_invoice: tanggalAtauNull(x.tanggal_invoice) ?? tanggalTerima,
    supplier: supplier(x.supplier),
    po: po(x.po),
    jatuh_tempo: tanggalAtauNull(x.jatuh_tempo),
    dibayar_tunai: dibayarTunai,
    total,
    total_awal: x.total_awal === undefined || x.total_awal === null ? total : rupiah(x.total_awal),
    nilai_barang: rupiahAtauNull(x.nilai_barang),
    rincian: bacaRincian(x.rincian_selisih),
    dibayar_tunai_dari: dibayarTunai ? asalUang(x.dibayar_tunai_dari, peta) : null,
    batal_at: tanggalAtauNull(x.batal_at),
    url_operasional: url(x.url_operasional),
  };
  if (!hasil.penerimaan_ids.includes(penerimaanId)) hasil.penerimaan_ids.push(penerimaanId);
  if (hasil.rincian && hasil.nilai_barang !== null) {
    const r = hasil.rincian;
    wajib(hasil.nilai_barang + r.ongkir - r.potongan + r.lainnya === total);
  }
  return hasil;
}

function bacaKoreksi(x) {
  wajib(objek(x) && objek(x.invoice));
  const hasil = {
    id: uuid(x.id),
    tanggal: tanggal(x.tanggal),
    invoice_id: uuid(x.invoice.id),
    invoice_nomor: teksAtauNull(x.invoice.nomor),
    supplier: supplier(x.supplier),
    total_sebelum: rupiah(x.total_sebelum),
    total_sesudah: rupiah(x.total_sesudah),
    selisih: rupiahBertanda(x.selisih),
    alasan: String(x.alasan ?? ""),
    dikoreksi_oleh: String(x.dikoreksi_oleh ?? ""),
    batal_at: tanggalAtauNull(x.batal_at),
    url_operasional: url(x.url_operasional),
  };
  wajib(hasil.total_sesudah - hasil.total_sebelum === hasil.selisih);
  return hasil;
}

function bacaUangSupplier(x, peta, kolomRekening) {
  wajib(objek(x) && objek(x.invoice));
  return {
    id: uuid(x.id),
    tanggal: tanggal(x.tanggal),
    jumlah: rupiah(x.jumlah),
    invoice_id: uuid(x.invoice.id),
    invoice_nomor: teksAtauNull(x.invoice.nomor),
    penerimaan_id: uuidAtauNull(x.penerimaan_id),
    supplier: supplier(x.supplier),
    po: po(x.po),
    metode: metode(x.metode),
    rekening: rekening(x[kolomRekening], peta),
    referensi_transfer: teksAtauNull(x.referensi_transfer),
    batal_at: tanggalAtauNull(x.batal_at),
    url_operasional: url(x.url_operasional),
  };
}

function bacaRetur(x) {
  wajib(objek(x) && Array.isArray(x.baris) && teksIsi(x.nomor));
  wajib(x.invoice === null || x.invoice === undefined || objek(x.invoice));
  const baris = x.baris.map((b) => {
    wajib(objek(b));
    return {
      nama: String(b.nama ?? ""),
      jenis: jenisBaris(b),
      jumlah: Number(b.jumlah ?? 0),
      satuan: String(b.satuan ?? ""),
      nilai: rupiah(b.nilai),
      nilai_persediaan: rupiahAtauNull(b.nilai_persediaan),
    };
  });
  const total = rupiah(x.total);
  wajib(total === jumlahSen(baris, (b) => b.nilai));
  return {
    id: uuid(x.id),
    nomor: x.nomor,
    tanggal: tanggal(x.tanggal),
    supplier: supplier(x.supplier),
    po: po(x.po),
    penerimaan_id: uuid(x.penerimaan_id),
    invoice_id: x.invoice ? uuid(x.invoice.id) : null,
    invoice_nomor: x.invoice ? teksAtauNull(x.invoice.nomor) : null,
    alasan: String(x.alasan ?? ""),
    total,
    nilai_persediaan: rupiahAtauNull(x.nilai_persediaan),
    baris,
    batal_at: tanggalAtauNull(x.batal_at),
    url_operasional: url(x.url_operasional),
  };
}

function bacaPersediaan(x) {
  wajib(objek(x) && Array.isArray(x.barang));
  const perJenis = perJenisKosong();
  let tanpaHarga = 0;
  for (const b of x.barang) {
    wajib(objek(b));
    const jenis = jenisBaris(b);
    if (b.nilai === null || b.nilai === undefined) {
      if (Number(b.jumlah ?? 0) !== 0) tanpaHarga += 1;
      continue;
    }
    perJenis[jenis] += rupiah(b.nilai);
  }
  return {
    id: uuid(x.id),
    tanggal: tanggal(x.tanggal),
    dihitung_at: typeof x.dihitung_at === "string" ? x.dihitung_at : null,
    total_nilai: rupiah(x.total_nilai),
    per_jenis: perJenis,
    jumlah_barang: Number(x.jumlah_barang ?? x.barang.length),
    jumlah_barang_dihitung: Number(x.jumlah_barang_dihitung ?? 0),
    jumlah_tanpa_harga: tanpaHarga,
    url_operasional: url(x.url_operasional),
  };
}

function bacaPeriodeTerkunci(v) {
  wajib(v === undefined || v === null || Array.isArray(v));
  return (v ?? []).map((p) => {
    wajib(objek(p));
    return { periode: String(p.periode ?? ""), dari: tanggal(p.dari), sampai: tanggal(p.sampai), dikunci_oleh: String(p.dikunci_oleh ?? "") };
  });
}

/**
 * Bagian pembelian dari jawaban /kejadian (kontrak bagian 12).
 * @returns {{ penerimaan, invoice, koreksi, pembayaran, retur, pengembalian, persediaan, periode_terkunci, cek_invoice, rekening: Map }}
 */
export function bacaPembelian(data) {
  wajib(objek(data));
  const peta = new Map();
  return {
    penerimaan: daftar(data, "penerimaan_barang").map((x) => bacaPenerimaan(x, peta)),
    invoice: daftar(data, "invoice_supplier").map((x) => bacaInvoice(x, peta)),
    koreksi: daftar(data, "koreksi_invoice_supplier").map(bacaKoreksi),
    pembayaran: daftar(data, "pembayaran_supplier").map((x) => bacaUangSupplier(x, peta, "rekening_asal")),
    retur: daftar(data, "retur_pembelian").map(bacaRetur),
    pengembalian: daftar(data, "pengembalian_supplier").map((x) => bacaUangSupplier(x, peta, "rekening_tujuan")),
    persediaan: daftar(data, "nilai_persediaan").map(bacaPersediaan),
    periode_terkunci: bacaPeriodeTerkunci(data.periode_terkunci),
    cek_invoice: daftar(data, "cek_invoice_supplier").map((c) => {
      wajib(objek(c));
      return {
        id_invoice: uuid(c.id_invoice),
        nomor_invoice: teksAtauNull(c.nomor_invoice),
        sisa: rupiah(c.sisa_rp),
        harus_dikembalikan: rupiah(c.harus_dikembalikan_rp ?? 0),
      };
    }),
    rekening: peta,
  };
}

/**
 * Jawaban /hutang (kontrak bagian 11): satu baris per invoice supplier yang masih tercatat sebagai hutang.
 * @returns {{ generated_at, hari_ini, per_tanggal, baris, periode_terkunci }}
 */
export function bacaHutang(data) {
  wajib(objek(data) && Array.isArray(data.baris));
  const baris = data.baris.map((b) => {
    wajib(objek(b));
    wajib(b.umur_hutang === null || b.umur_hutang === undefined || KELOMPOK_UMUR.includes(b.umur_hutang));
    wajib(STATUS_HUTANG.includes(b.status));
    const r = {
      id: uuid(b.id_dokumen),
      nomor: teksAtauNull(b.nomor_invoice),
      penerimaan_id: uuid(b.penerimaan_id),
      penerimaan_ids: (Array.isArray(b.penerimaan_ids) ? b.penerimaan_ids : [b.penerimaan_id]).map(uuid),
      po: po(b.po),
      supplier: supplier(b.supplier),
      tanggal_terima: tanggal(b.tanggal_dokumen),
      tanggal_invoice: tanggalAtauNull(b.tanggal_invoice) ?? b.tanggal_dokumen,
      jatuh_tempo: tanggalAtauNull(b.jatuh_tempo),
      total: rupiah(b.total_tagihan_rp),
      retur: rupiah(b.total_retur_rp ?? 0),
      dibayar: rupiah(b.dibayar_rp),
      dikembalikan: rupiah(b.dikembalikan_rp ?? 0),
      sisa: rupiah(b.sisa_rp),
      harus_dikembalikan: rupiah(b.harus_dikembalikan_rp ?? 0),
      umur: b.umur_hutang ?? null,
      status: b.status,
      dibayar_tunai: b.dibayar_tunai === true,
      url_operasional: url(b.url_operasional),
    };
    // Kontrak 11.4: tagihan − retur − (dibayar − dikembalikan) = sisa − harus dikembalikan.
    wajib(r.total - r.retur - (r.dibayar - r.dikembalikan) === r.sisa - r.harus_dikembalikan);
    return r;
  });
  return {
    generated_at: data.generated_at,
    hari_ini: data.hari_ini_jakarta ?? null,
    per_tanggal: data.per_tanggal ?? null,
    baris,
    per_supplier: Array.isArray(data.per_supplier) ? data.per_supplier : null,
    periode_terkunci: bacaPeriodeTerkunci(data.periode_terkunci),
  };
}
