// Jurnal otomatis pembelian (rancangan "Pembelian di EATS" tahap E, disetujui 15 Des 2026). Fungsi murni:
// tidak membaca database, tidak memanggil jaringan; sinkron dan pratinjau memakai hitungan yang sama.
//
//   Barang diterima        D Persediaan Bahan Baku / Packaging, Beban Kebersihan   K Hutang Pembelian Belum Ditagih
//   Belanja tunai          D Hutang Pembelian Belum Ditagih                         K Kas/Bank asal
//   Invoice supplier       D Hutang Pembelian Belum Ditagih (semua barang invoice)
//                          + Ongkos Kirim Pembelian / Biaya Lain (selisih lebih)    K Utang Usaha (atau Kas/Bank asal
//                                                                                     kalau "sudah dibayar tunai")
//                                                                                   + Diskon Pembelian (selisih kurang)
//   Koreksi nilai invoice  naik: D Ongkos Kirim Pembelian K Utang Usaha; turun: D Utang Usaha K Diskon Pembelian
//   Bayar supplier         D Utang Usaha                                            K Kas/Bank asal
//   Retur pembelian        D Utang Usaha (atau Hutang Belum Ditagih kalau belum ada invoice)
//                                                                                   K Persediaan (nilai rata-rata)
//                                                                                   ± selisih ke HPP
//   Uang kembali supplier  D Kas/Bank                                               K Utang Usaha
//
// Pembayaran supplier TIDAK dicatat lagi di Kas & Bank EATS: jurnal di atas sudah mengurangi Kas/Bank.
// Semua dihitung ulang dari keadaan Operasional saat ini (invoice, retur, koreksi), sama dengan penjualan.
import { dariSen } from "../../shared/uang.js";
import { baris } from "../jurnal-otomatis/susun.js";

const URUTAN = {
  penerimaan_barang: 1,
  belanja_tunai: 2,
  invoice_supplier: 3,
  koreksi_invoice_supplier: 4,
  retur_pembelian: 5,
  pembayaran_supplier: 6,
  pengembalian_supplier: 7,
  hpp_bulanan: 8,
};

/** Akun pemetaan untuk satu jenis barang. Barang jadi (jarang dibeli) masuk Persediaan Bahan Baku. */
export const KUNCI_JENIS = {
  bahan_baku: "persediaan_bahan_baku",
  barang_jadi: "persediaan_bahan_baku",
  packaging: "persediaan_packaging",
  cleaning: "beban_kebersihan",
};

const terbesar = (a, b) => (a > b ? a : b);
const pendek = (id) => id.slice(0, 8);
const tglId = (t) => `${t.slice(8, 10)}/${t.slice(5, 7)}/${t.slice(0, 4)}`;
export const nomorPenerimaan = (r) => `${r.supplier.nama} ${tglId(r.tanggal)} (${pendek(r.id)})`;
export const nomorInvoice = (i) => i.nomor ?? `Invoice tanpa nomor (${pendek(i.id)})`;
/** Tanggal jurnal invoice: tanggal invoice, tetapi tidak sebelum barangnya diterima. */
export const tanggalJurnalInvoice = (i) => terbesar(i.tanggal_invoice, i.tanggal);

/**
 * @param p hasil bacaPembelian
 * @param {{ mulaiBuku: string, pemakai: { akun, kasBank } }} opsi  pemakai dari buatPemakai (susun.js)
 * @returns {{ jurnal: object[], peringatan: object[] }}
 */
export function susunJurnalPembelian(p, { mulaiBuku, pemakai }) {
  const { akun, kasBank } = pemakai;
  const jurnal = [];
  const peringatan = [];
  const ingat = (jenis, nomor, url_operasional, pesan) => peringatan.push({ jenis, nomor, url_operasional, pesan });

  const tambah = (jenis, x, isi) => {
    const bernilai = isi.baris.filter((b) => b.debit > 0n || b.kredit > 0n);
    if (!bernilai.length) return;
    jurnal.push({ jenis, kejadian_id: x.id, nomor: isi.nomor, tanggal: isi.tanggal, url_operasional: x.url_operasional ?? null, keterangan: isi.keterangan, baris: bernilai });
  };

  /** Kas/Bank asal uang belanja tunai. Tanpa keterangan asal (catatan lama) → Kas, dengan peringatan. */
  const asal = (a, nomor, url) => {
    if (!a) {
      ingat("asal_uang_kosong", nomor, url, `${nomor}: Operasional tidak mengirim asal uang belanja tunai. Dibukukan dari Kas (tunai); periksa di Operasional.`);
      return kasBank("tunai", null);
    }
    return kasBank(a.metode, a.rekening);
  };

  const penerimaanPer = new Map(p.penerimaan.map((r) => [r.id, r]));
  const invoicePer = new Map(p.invoice.filter((i) => !i.batal_at).map((i) => [i.id, i]));
  const koreksiPer = new Map();
  for (const k of p.koreksi) if (!k.batal_at) koreksiPer.set(k.invoice_id, [...(koreksiPer.get(k.invoice_id) ?? []), k]);

  // ── Barang diterima ──────────────────────────────────────────────────────
  for (const r of p.penerimaan) {
    if (r.batal_at || r.tanggal < mulaiBuku) continue;
    const per = new Map();
    for (const b of r.baris) per.set(KUNCI_JENIS[b.jenis], (per.get(KUNCI_JENIS[b.jenis]) ?? 0n) + b.total);
    const nomor = nomorPenerimaan(r);
    tambah("penerimaan_barang", r, {
      nomor,
      tanggal: r.tanggal,
      keterangan: `Barang diterima dari ${r.supplier.nama}`,
      baris: [
        ...[...per].map(([kunci, sen]) => baris(akun(kunci), sen, 0n)),
        baris(akun("hutang_belum_ditagih"), 0n, r.total, { dokumen: r.id }),
      ],
    });
  }

  // ── Belanja tunai (Tambah Stok "dibayar tunai") ─────────────────────────
  for (const r of p.penerimaan) {
    if (r.batal_at || r.status_bayar !== "tunai" || r.invoice_id) continue;
    const tanggal = terbesar(r.dibayar_tunai_dari?.tanggal ?? r.tanggal, r.tanggal);
    if (tanggal < mulaiBuku) continue;
    const nomor = nomorPenerimaan(r);
    tambah("belanja_tunai", r, {
      nomor,
      tanggal,
      keterangan: `Belanja tunai ke ${r.supplier.nama}`,
      baris: [baris(akun("hutang_belum_ditagih"), r.total, 0n, { dokumen: r.id }), baris(asal(r.dibayar_tunai_dari, nomor, r.url_operasional), 0n, r.total, { otomatis: true })],
    });
  }

  // ── Invoice supplier ─────────────────────────────────────────────────────
  for (const i of invoicePer.values()) {
    const tanggal = tanggalJurnalInvoice(i);
    if (tanggal < mulaiBuku) continue;
    const nomor = nomorInvoice(i);
    const adaKoreksi = koreksiPer.has(i.id);
    const dasar = adaKoreksi ? i.total_awal : i.total;
    const isi = [];
    let barang = 0n;
    const hilang = [];
    for (const id of i.penerimaan_ids) {
      const r = penerimaanPer.get(id);
      if (!r) {
        hilang.push(id);
        continue;
      }
      if (r.batal_at) continue;
      isi.push(baris(akun("hutang_belum_ditagih"), r.total, 0n, { dokumen: r.id, catatan: `Barang diterima ${tglId(r.tanggal)}` }));
      barang += r.total;
    }
    if (hilang.length) {
      // Tambah Stok lama di luar rentang data: nilai barangnya diambil dari invoice.
      const sisa = (i.nilai_barang ?? dasar) - barang;
      if (sisa > 0n) {
        isi.push(baris(akun("hutang_belum_ditagih"), sisa, 0n, { catatan: "Barang diterima di luar rentang data" }));
        barang += sisa;
      }
      ingat("penerimaan_tidak_ada", nomor, i.url_operasional, `${nomor}: ${hilang.length} data barang diterima tidak ikut terkirim dari Operasional; nilai barangnya diambil dari invoice. Periksa Hutang Pembelian Belum Ditagih.`);
    }
    const r = i.rincian;
    if (!adaKoreksi && r && i.nilai_barang === barang) {
      if (r.ongkir > 0n) isi.push(baris(akun("ongkir_pembelian"), r.ongkir, 0n, { catatan: "Ongkos kirim di invoice" }));
      if (r.lainnya > 0n) isi.push(baris(akun("lainnya_pembelian"), r.lainnya, 0n, { catatan: r.keterangan_lainnya ?? "Biaya lain di invoice" }));
      if (r.potongan > 0n) isi.push(baris(akun("diskon_pembelian"), 0n, r.potongan, { catatan: "Potongan di invoice" }));
      if (r.lainnya < 0n) isi.push(baris(akun("diskon_pembelian"), 0n, -r.lainnya, { catatan: r.keterangan_lainnya ?? "Pengurang lain di invoice" }));
    } else {
      const selisih = dasar - barang;
      if (selisih > 0n) isi.push(baris(akun("ongkir_pembelian"), selisih, 0n, { catatan: "Selisih invoice dengan nilai barang" }));
      if (selisih < 0n) isi.push(baris(akun("diskon_pembelian"), 0n, -selisih, { catatan: "Selisih invoice dengan nilai barang" }));
    }
    const lawan = i.dibayar_tunai
      ? baris(asal(i.dibayar_tunai_dari, nomor, i.url_operasional), 0n, dasar, { otomatis: true })
      : baris(akun("utang_usaha"), 0n, dasar, { dokumen: i.id });
    isi.push(lawan);
    tambah("invoice_supplier", i, { nomor, tanggal, keterangan: `Invoice ${nomor} dari ${i.supplier.nama}${i.dibayar_tunai ? " (dibayar tunai)" : ""}`, baris: isi });
  }

  // ── Koreksi nilai invoice ────────────────────────────────────────────────
  for (const k of p.koreksi) {
    if (k.batal_at || k.selisih === 0n) continue;
    const i = invoicePer.get(k.invoice_id);
    const tanggal = i ? terbesar(k.tanggal, tanggalJurnalInvoice(i)) : k.tanggal;
    if (tanggal < mulaiBuku) continue;
    const nomor = k.invoice_nomor ?? (i ? nomorInvoice(i) : `Invoice ${pendek(k.invoice_id)}`);
    const tunai = i?.dibayar_tunai === true;
    const sisiUtang = (debit, kredit) =>
      tunai ? baris(asal(i.dibayar_tunai_dari, nomor, k.url_operasional), debit, kredit, { otomatis: true }) : baris(akun("utang_usaha"), debit, kredit, { dokumen: k.invoice_id });
    const isi =
      k.selisih > 0n
        ? [baris(akun("ongkir_pembelian"), k.selisih, 0n, { catatan: k.alasan }), sisiUtang(0n, k.selisih)]
        : [sisiUtang(-k.selisih, 0n), baris(akun("diskon_pembelian"), 0n, -k.selisih, { catatan: k.alasan })];
    tambah("koreksi_invoice_supplier", k, { nomor, tanggal, keterangan: `Koreksi nilai invoice ${nomor} (${k.supplier.nama})`, baris: isi });
  }

  // ── Retur pembelian ──────────────────────────────────────────────────────
  for (const r of p.retur) {
    if (r.batal_at || r.tanggal < mulaiBuku) continue;
    const terima = penerimaanPer.get(r.penerimaan_id);
    const debit = r.invoice_id
      ? baris(akun("utang_usaha"), r.total, 0n, { dokumen: r.invoice_id })
      : baris(akun("hutang_belum_ditagih"), r.total, 0n, { dokumen: r.penerimaan_id });
    if (!r.invoice_id && terima?.status_bayar === "tunai") {
      ingat("retur_belanja_tunai", r.nomor, r.url_operasional, `${r.nomor}: retur dari belanja tunai. Kalau supplier mengembalikan uangnya, catat uang masuknya di Kas & Bank EATS ke akun Hutang Pembelian Belum Ditagih.`);
    }
    const per = new Map();
    let tanpaNilai = false;
    for (const b of r.baris) {
      const kunci = KUNCI_JENIS[b.jenis];
      // Kebersihan sudah menjadi beban sebesar harga beli, jadi dibalik sebesar harga beli juga.
      let nilai = b.jenis === "cleaning" ? b.nilai : b.nilai_persediaan;
      if (nilai === null) {
        tanpaNilai = true;
        nilai = b.nilai;
      }
      per.set(kunci, (per.get(kunci) ?? 0n) + nilai);
    }
    if (tanpaNilai) ingat("retur_tanpa_nilai_stok", r.nomor, r.url_operasional, `${r.nomor}: nilai stok rata-rata belum ada, jadi persediaan dikurangi sebesar harga beli.`);
    const kredit = [...per].map(([kunci, sen]) => baris(akun(kunci), 0n, sen));
    const selisih = r.total - [...per.values()].reduce((s, x) => s + x, 0n);
    if (selisih > 0n) kredit.push(baris(akun("hpp"), 0n, selisih, { catatan: "Selisih harga beli dengan nilai stok" }));
    if (selisih < 0n) kredit.unshift(baris(akun("hpp"), -selisih, 0n, { catatan: "Selisih harga beli dengan nilai stok" }));
    tambah("retur_pembelian", r, {
      nomor: r.nomor,
      tanggal: r.tanggal,
      keterangan: `Retur pembelian ${r.nomor} ke ${r.supplier.nama}${r.invoice_nomor ? ` (invoice ${r.invoice_nomor})` : ""}`,
      baris: [debit, ...kredit],
    });
  }

  // ── Bayar supplier ───────────────────────────────────────────────────────
  for (const b of p.pembayaran) {
    if (b.batal_at || b.tanggal < mulaiBuku) continue;
    const nomor = b.invoice_nomor ?? `Invoice ${pendek(b.invoice_id)}`;
    tambah("pembayaran_supplier", b, {
      nomor,
      tanggal: b.tanggal,
      keterangan: `Bayar ${nomor} ke ${b.supplier.nama}`,
      baris: [baris(akun("utang_usaha"), b.jumlah, 0n, { dokumen: b.invoice_id }), baris(kasBank(b.metode, b.rekening), 0n, b.jumlah, { otomatis: true })],
    });
  }

  // ── Uang kembali dari supplier ───────────────────────────────────────────
  for (const x of p.pengembalian) {
    if (x.batal_at || x.tanggal < mulaiBuku) continue;
    const nomor = x.invoice_nomor ?? `Invoice ${pendek(x.invoice_id)}`;
    tambah("pengembalian_supplier", x, {
      nomor,
      tanggal: x.tanggal,
      keterangan: `Uang kembali dari ${x.supplier.nama} untuk ${nomor}`,
      baris: [baris(kasBank(x.metode, x.rekening), x.jumlah, 0n, { otomatis: true }), baris(akun("utang_usaha"), 0n, x.jumlah, { dokumen: x.invoice_id })],
    });
  }

  jurnal.sort((a, b) => a.tanggal.localeCompare(b.tanggal) || URUTAN[a.jenis] - URUTAN[b.jenis] || a.nomor.localeCompare(b.nomor) || a.kejadian_id.localeCompare(b.kejadian_id));
  return { jurnal, peringatan };
}

/** Jumlah per dokumen di satu akun (kredit − debit), dari daftar jurnal. */
function perDokumen(jurnal, akunId) {
  const per = new Map();
  if (!akunId) return per;
  for (const j of jurnal) {
    for (const b of j.baris) {
      if (b.akun_id !== akunId || !b.dokumen_operasional_id) continue;
      per.set(b.dokumen_operasional_id, (per.get(b.dokumen_operasional_id) ?? 0n) + b.kredit - b.debit);
    }
  }
  return per;
}

/**
 * Cek silang pembelian:
 *   per invoice   sisa Utang Usaha menurut jurnal EATS = sisa − harus dikembalikan menurut Operasional
 *   per Tambah Stok  Hutang Pembelian Belum Ditagih menurut EATS = nilai yang belum ditagih menurut Operasional
 * Hanya dokumen yang masuk buku (invoice bertanggal mulai `mulaiBuku`, Tambah Stok mulai `mulaiBuku`).
 * @returns {{ peringatan: object[], ringkas: { invoice_dicek, invoice_beda, penerimaan_dicek, penerimaan_beda,
 *            belum_ditagih_eats, belum_ditagih_operasional } }}
 */
export function cekPembelian(jurnal, p, { mulaiBuku, akunUtang, akunBelumDitagih }) {
  const peringatan = [];
  const utang = perDokumen(jurnal, akunUtang);
  const belum = perDokumen(jurnal, akunBelumDitagih);
  const invoicePer = new Map(p.invoice.filter((i) => !i.batal_at).map((i) => [i.id, i]));
  const ringkas = { invoice_dicek: 0, invoice_beda: 0, penerimaan_dicek: 0, penerimaan_beda: 0, belum_ditagih_eats: 0n, belum_ditagih_operasional: 0n };

  for (const c of p.cek_invoice) {
    const i = invoicePer.get(c.id_invoice);
    if (!i || i.dibayar_tunai || tanggalJurnalInvoice(i) < mulaiBuku) continue;
    ringkas.invoice_dicek += 1;
    const eats = utang.get(i.id) ?? 0n;
    const operasional = c.sisa - c.harus_dikembalikan;
    if (eats !== operasional) {
      ringkas.invoice_beda += 1;
      peringatan.push({
        jenis: "cek_invoice_supplier",
        nomor: nomorInvoice(i),
        url_operasional: i.url_operasional,
        menurut_eats: dariSen(eats),
        menurut_operasional: dariSen(operasional),
        pesan: `${nomorInvoice(i)} (${i.supplier.nama}): sisa hutang menurut EATS ${dariSen(eats)}, menurut Operasional ${dariSen(operasional)}.`,
      });
    }
  }

  const returTanpaInvoice = new Map();
  for (const r of p.retur) if (!r.batal_at && !r.invoice_id) returTanpaInvoice.set(r.penerimaan_id, (returTanpaInvoice.get(r.penerimaan_id) ?? 0n) + r.total);
  for (const r of p.penerimaan) {
    if (r.batal_at || r.tanggal < mulaiBuku) continue;
    ringkas.penerimaan_dicek += 1;
    const retur = returTanpaInvoice.get(r.id) ?? 0n;
    const selesai = Boolean(r.invoice_id) || r.status_bayar === "tunai";
    const operasional = (selesai ? 0n : r.total) - retur;
    const eats = belum.get(r.id) ?? 0n;
    ringkas.belum_ditagih_eats += eats;
    ringkas.belum_ditagih_operasional += operasional;
    if (eats !== operasional) {
      ringkas.penerimaan_beda += 1;
      const nomor = nomorPenerimaan(r);
      peringatan.push({
        jenis: "cek_penerimaan_barang",
        nomor,
        url_operasional: r.url_operasional,
        menurut_eats: dariSen(eats),
        menurut_operasional: dariSen(operasional),
        pesan: `${nomor}: belum ditagih menurut EATS ${dariSen(eats)}, menurut Operasional ${dariSen(operasional)}.`,
      });
    }
  }
  return {
    peringatan,
    ringkas: { ...ringkas, belum_ditagih_eats: dariSen(ringkas.belum_ditagih_eats), belum_ditagih_operasional: dariSen(ringkas.belum_ditagih_operasional) },
  };
}
