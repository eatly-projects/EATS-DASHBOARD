// Membaca jawaban GET /api/eaats/kejadian dari aplikasi Operasional (kontrak INTEGRASI-EAATS.md bagian 9)
// menjadi bentuk yang siap disusun jadi jurnal. Semua rupiah diubah ke sen (BigInt) di sini, jadi
// penyusun jurnal tidak pernah menyentuh angka pecahan.
//
// Isi yang tidak sesuai kontrak ditolak utuh (502), bukan dilewati diam-diam: jurnal dari data yang
// setengah terbaca lebih berbahaya daripada sinkron yang berhenti.
import { AppError } from "../../shared/http.js";
import { tanggalSah } from "../../shared/tanggal.js";

/** Lini bisnis dari Operasional (`segmen`). `null` = tanpa lini bisnis. */
export const SEGMEN_OPERASIONAL = ["maklon", "retail", "horeca", "modern_trade"];
const METODE = ["transfer", "tunai", "pindah_dokumen"];
const KODE_BIAYA = ["ongkir", "lainnya"];

const tidakDikenali = () =>
  new AppError(502, "OPERASIONAL_TIDAK_DIKENALI", "Isi data kejadian dari Operasional tidak bisa dibaca.");

function wajib(syarat) {
  if (!syarat) throw tidakDikenali();
}
const teksIsi = (v) => typeof v === "string" && v.trim() !== "";
const POLA_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Id dari Operasional disimpan di kolom uuid EATS: wajib uuid, diseragamkan ke huruf kecil. */
function uuid(v) {
  wajib(typeof v === "string" && POLA_UUID.test(v));
  return v.toLowerCase();
}
const uuidAtauNull = (v) => (v === null || v === undefined ? null : uuid(v));
const objek = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

/** Rupiah bulat ≥ 0 → sen. */
function rupiah(v) {
  wajib(Number.isInteger(v) && v >= 0);
  return BigInt(v) * 100n;
}
function tanggal(v) {
  wajib(typeof v === "string" && tanggalSah(v));
  return v;
}
const tanggalAtauNull = (v) => (v === null || v === undefined ? null : tanggal(v));

function customer(c) {
  wajib(objek(c) && teksIsi(c.nama));
  return { id: c.id ?? null, kode: c.kode ?? null, nama: c.nama };
}

function dokumen(d, jenisBoleh = ["co", "invoice_po"]) {
  wajib(objek(d) && jenisBoleh.includes(d.jenis) && teksIsi(d.nomor));
  return { jenis: d.jenis, id: uuid(d.id), nomor: d.nomor, batal_at: tanggalAtauNull(d.batal_at) };
}

function rekening(r, peta) {
  if (r === null || r === undefined) return null;
  wajib(objek(r));
  const hasil = { id: uuid(r.id), bank: String(r.bank ?? ""), nomor_akhir: String(r.nomor_akhir ?? "") };
  peta.set(hasil.id, { bank: hasil.bank, nomor_akhir: hasil.nomor_akhir });
  return hasil;
}

/** Kolom bersama setiap kejadian (kontrak 9.1). */
function umum(x, dok) {
  wajib(objek(x) && teksIsi(x.nomor));
  wajib(x.segmen === null || x.segmen === undefined || SEGMEN_OPERASIONAL.includes(x.segmen));
  return {
    id: uuid(x.id),
    nomor: x.nomor,
    tanggal: tanggal(x.tanggal),
    dokumen: dok,
    customer: customer(x.customer),
    segmen: x.segmen ?? null,
    url_operasional: typeof x.url_operasional === "string" ? x.url_operasional : null,
    batal_at: tanggalAtauNull(x.batal_at),
  };
}

function bacaTagihan(t) {
  wajib(objek(t));
  // Untuk tagihan, dokumen asal = dirinya sendiri; dibentuk dari kolomnya kalau `dokumen` tidak dikirim.
  const dok = dokumen(t.dokumen ?? { jenis: t.jenis_dokumen, id: t.id, nomor: t.nomor, batal_at: t.batal_at ?? null });
  const hasil = { ...umum(t, dok), jenis_dokumen: dok.jenis };
  hasil.nilai_barang = rupiah(t.nilai_barang);
  hasil.diskon = rupiah(t.diskon ?? 0);
  wajib(Array.isArray(t.biaya_tambahan ?? []));
  hasil.biaya_tambahan = (t.biaya_tambahan ?? []).map((b) => {
    wajib(objek(b) && KODE_BIAYA.includes(b.kode));
    return { kode: b.kode, nama: String(b.nama ?? ""), nilai: rupiah(b.nilai) };
  });
  hasil.total = rupiah(t.total);
  const hitung = hasil.nilai_barang - hasil.diskon + hasil.biaya_tambahan.reduce((s, b) => s + b.nilai, 0n);
  wajib(hitung === hasil.total);
  return hasil;
}

function bacaUang(x, petaRekening, kolomRekening, jenisDokumen) {
  const hasil = umum(x, dokumen(x?.dokumen, jenisDokumen));
  wajib(x.metode === null || x.metode === undefined || METODE.includes(x.metode));
  hasil.jumlah = rupiah(x.jumlah);
  hasil.metode = x.metode ?? null;
  hasil.rekening = rekening(x[kolomRekening], petaRekening);
  hasil.pasangan_id = uuidAtauNull(x.pasangan_id);
  return hasil;
}

function bacaCekDokumen(c) {
  wajib(objek(c));
  return {
    jenis_dokumen: c.jenis_dokumen,
    id_dokumen: uuid(c.id_dokumen),
    nomor_dokumen: String(c.nomor_dokumen ?? ""),
    sisa: rupiah(c.sisa_rp),
    harus_dikembalikan: rupiah(c.harus_dikembalikan_rp ?? 0),
  };
}

/**
 * @param data objek `data` jawaban /kejadian (sudah lolos bentuk minimal di penghubung)
 * @returns {{ generated_at, tagihan, retur, pembayaran, pengembalian, cek_dokumen, rekening: Map }}
 */
export function bacaKejadian(data) {
  wajib(objek(data));
  for (const k of ["tagihan", "retur", "pembayaran", "pengembalian", "cek_dokumen"]) wajib(Array.isArray(data[k]));
  wajib(data.pembayaran_invoice_tanpa_co === undefined || Array.isArray(data.pembayaran_invoice_tanpa_co));
  const petaRekening = new Map();
  return {
    generated_at: data.generated_at,
    tagihan: data.tagihan.map(bacaTagihan),
    retur: data.retur.map((r) => ({ ...umum(r, dokumen(r?.dokumen)), nilai: rupiah(r.nilai) })),
    pembayaran: data.pembayaran.map((p) => {
      const hasil = bacaUang(p, petaRekening, "rekening_tujuan");
      wajib(p.status === "menunggu" || p.status === "dikonfirmasi");
      hasil.status = p.status;
      hasil.referensi_transfer = p.referensi_transfer ?? null;
      return hasil;
    }),
    pengembalian: data.pengembalian.map((p) => bacaUang(p, petaRekening, "rekening_asal")),
    // Kontrak bagian 15 (§100): hanya pembayaran yang sudah dikonfirmasi. Jawaban lama tanpa daftar ini = kosong.
    pembayaran_invoice_tanpa_co: (data.pembayaran_invoice_tanpa_co ?? []).map((p) => {
      wajib(p?.status === "dikonfirmasi");
      return bacaUang(p, petaRekening, "rekening_tujuan", ["invoice_tanpa_co"]);
    }),
    cek_dokumen: data.cek_dokumen.map(bacaCekDokumen),
    rekening: petaRekening,
  };
}

/**
 * Menggabungkan jawaban beberapa rentang (rentang paling panjang 366 hari) menjadi satu `data`.
 * Kejadian yang sama di dua jawaban hanya dipakai sekali; `generated_at` = yang paling awal.
 */
export function gabungPotongan(daftar) {
  const unik = (larik, kunci) => [...new Map(larik.map((x) => [x?.[kunci], x])).values()];
  const satukan = (k, kunci = "id") => unik(daftar.flatMap((d) => d[k] ?? []), kunci);
  return {
    generated_at: daftar.map((d) => d.generated_at).sort()[0],
    tagihan: satukan("tagihan"),
    retur: satukan("retur"),
    pembayaran: satukan("pembayaran"),
    pengembalian: satukan("pengembalian"),
    pembayaran_invoice_tanpa_co: satukan("pembayaran_invoice_tanpa_co"),
    cek: daftar.flatMap((d) => d.cek ?? []),
    cek_dokumen: satukan("cek_dokumen", "id_dokumen"),
    // Pembelian (kontrak bagian 12). Daftar yang tidak dikirim Operasional lama tetap tidak ada.
    ...Object.fromEntries(
      DAFTAR_PEMBELIAN.filter((k) => daftar.some((d) => Array.isArray(d[k]))).map((k) => [k, satukan(k, k === "cek_invoice_supplier" ? "id_invoice" : "id")]),
    ),
    ...(daftar.some((d) => Array.isArray(d.periode_terkunci)) ? { periode_terkunci: daftar.findLast((d) => Array.isArray(d.periode_terkunci)).periode_terkunci } : {}),
  };
}

const DAFTAR_PEMBELIAN = [
  "penerimaan_barang",
  "invoice_supplier",
  "koreksi_invoice_supplier",
  "pembayaran_supplier",
  "retur_pembelian",
  "pengembalian_supplier",
  "nilai_persediaan",
  "cek_invoice_supplier",
];
