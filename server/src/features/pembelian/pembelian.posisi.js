// Posisi pembelian menurut Operasional pada satu tanggal (`per`), dalam bentuk akun EATS. Fungsi murni.
// Dipakai Cek Pembelian (tahap E, Buku Besar tersimpan vs Operasional) dan Saldo Awal Pembelian (tahap F,
// per 31 Desember 2026), dengan aturan yang sama dengan jurnal otomatis pembelian (pembelian.susun.js):
//
//   Utang Usaha per invoice     dari /hutang?per_tanggal: hanya invoice yang tanggal jurnalnya (tanggal invoice,
//                               tidak sebelum barang diterima) paling lambat `per`, bukan "dibayar tunai";
//                               sisa − harus dikembalikan, dikurangi koreksi nilai yang berlaku sesudah `per`
//                               (/hutang memakai nilai invoice terkini).
//   Belum Ditagih per Tambah Stok  barang diterima paling lambat `per` yang pada `per` belum dijurnal invoice-nya
//                               dan belum dibayar tunai; dikurangi retur tanpa invoice sampai `per`.
//   Persediaan                  stok opname disetujui terakhir paling lambat `per`, per jenis barang.
import { dariSen } from "../../shared/uang.js";
import { nomorPenerimaan, tanggalJurnalInvoice } from "./pembelian.susun.js";

const terbesar = (a, b) => (a > b ? a : b);

/**
 * @param p hasil bacaPembelian (data dari paling sedikit 366 hari sebelum `per` sampai hari ini)
 * @param h hasil bacaHutang dengan per_tanggal = `per`
 * @returns {{ utang: Map<id,{sen,nomor,supplier,tanggal,url}>, belum: Map<id,{sen,nomor,supplier,tanggal,url}>,
 *            persediaan: { opname, bahan_baku, packaging } | null, peringatan: object[] }}
 */
export function posisiOperasional(p, h, { per }) {
  const peringatan = [];
  const ingat = (jenis, nomor, url_operasional, pesan) => peringatan.push({ jenis, nomor, url_operasional, pesan });

  const koreksiSesudah = new Map();
  const invoicePer = new Map(p.invoice.filter((i) => !i.batal_at).map((i) => [i.id, i]));
  for (const k of p.koreksi) {
    if (k.batal_at) continue;
    const i = invoicePer.get(k.invoice_id);
    const berlaku = i ? terbesar(k.tanggal, tanggalJurnalInvoice(i)) : k.tanggal;
    if (berlaku > per) koreksiSesudah.set(k.invoice_id, (koreksiSesudah.get(k.invoice_id) ?? 0n) + k.selisih);
  }

  const utang = new Map();
  for (const b of h.baris) {
    if (b.dibayar_tunai) continue;
    const tj = terbesar(b.tanggal_invoice, b.tanggal_terima);
    const nomor = b.nomor ?? `Invoice tanpa nomor (${b.id.slice(0, 8)})`;
    if (tj > per) {
      if (b.dibayar > 0n || b.retur > 0n) {
        ingat("dibayar_sebelum_invoice", nomor, b.url_operasional, `${nomor}: sudah dibayar atau diretur sebelum tanggal invoicenya (${tj}). Periksa hutangnya setelah jurnal invoice.`);
      }
      continue;
    }
    utang.set(b.id, {
      sen: b.sisa - b.harus_dikembalikan - (koreksiSesudah.get(b.id) ?? 0n),
      nomor,
      supplier: b.supplier.nama,
      tanggal: tj,
      url_operasional: b.url_operasional,
    });
  }

  const returTanpaInvoice = new Map();
  for (const r of p.retur) {
    if (r.batal_at || r.invoice_id || r.tanggal > per) continue;
    returTanpaInvoice.set(r.penerimaan_id, (returTanpaInvoice.get(r.penerimaan_id) ?? 0n) + r.total);
  }
  const belum = new Map();
  for (const r of p.penerimaan) {
    if (r.batal_at || r.tanggal > per) continue;
    const inv = r.invoice_id ? invoicePer.get(r.invoice_id) : null;
    const lunasTunai = r.status_bayar === "tunai" && !r.invoice_id && terbesar(r.dibayar_tunai_dari?.tanggal ?? r.tanggal, r.tanggal) <= per;
    const selesai = (inv && tanggalJurnalInvoice(inv) <= per) || lunasTunai;
    const sen = (selesai ? 0n : r.total) - (returTanpaInvoice.get(r.id) ?? 0n);
    if (sen !== 0n) belum.set(r.id, { sen, nomor: nomorPenerimaan(r), supplier: r.supplier.nama, tanggal: r.tanggal, url_operasional: r.url_operasional });
  }

  const opname = p.persediaan.filter((o) => o.tanggal <= per).sort((a, b) => a.tanggal.localeCompare(b.tanggal) || String(a.dihitung_at).localeCompare(String(b.dihitung_at))).at(-1);
  let persediaan = null;
  if (!opname) {
    ingat("opname_tidak_ada", "Stok opname", null, `Belum ada stok opname yang disetujui sampai ${per}. Nilai persediaan tidak bisa dihitung.`);
  } else {
    persediaan = {
      opname: { id: opname.id, tanggal: opname.tanggal, url_operasional: opname.url_operasional, jumlah_tanpa_harga: opname.jumlah_tanpa_harga },
      bahan_baku: opname.per_jenis.bahan_baku + opname.per_jenis.barang_jadi,
      packaging: opname.per_jenis.packaging,
    };
    if (opname.tanggal !== per) ingat("opname_bukan_akhir", "Stok opname", opname.url_operasional, `Stok opname terakhir bertanggal ${opname.tanggal}, bukan ${per}. Nilai persediaan memakai opname itu.`);
    if (opname.jumlah_tanpa_harga > 0) {
      ingat("opname_tanpa_harga", "Stok opname", opname.url_operasional, `${opname.jumlah_tanpa_harga} barang di stok opname ${opname.tanggal} belum punya harga, jadi tidak ikut dinilai.`);
    }
  }
  return { utang, belum, persediaan, peringatan };
}

const jumlah = (m) => [...m.values()].reduce((s, x) => s + x.sen, 0n);

/**
 * Bandingkan posisi Operasional dengan mutasi Buku Besar EATS (hasil mutasiPerDokumen sampai `per`).
 * Per dokumen hanya yang masuk buku (mulai `mulai`); saldo akun memakai semuanya (termasuk saldo awal).
 */
export function bandingkanPosisi(posisi, mutasi, { mulai, akun }) {
  const perDok = (akunId) => {
    const m = new Map();
    for (const x of mutasi) if (x.akun_id === akunId && x.dokumen_operasional_id) m.set(x.dokumen_operasional_id, (m.get(x.dokumen_operasional_id) ?? 0n) + x.kredit - x.debit);
    return m;
  };
  const saldo = (akunId, sisi) => mutasi.filter((x) => x.akun_id === akunId).reduce((s, x) => s + (sisi === "kredit" ? x.kredit - x.debit : x.debit - x.kredit), 0n);
  const banding = (eats, operasional) => ({ eats: dariSen(eats), operasional: dariSen(operasional), selisih: dariSen(eats - operasional), cocok: eats === operasional });

  const beda = [];
  const dokumen = (peta, akunId, jenis, label) => {
    const eats = perDok(akunId);
    let dicek = 0;
    for (const [id, x] of peta) {
      if (x.tanggal < mulai) continue;
      dicek += 1;
      const e = eats.get(id) ?? 0n;
      if (e !== x.sen) {
        beda.push({ jenis, nomor: x.nomor, url_operasional: x.url_operasional, menurut_eats: dariSen(e), menurut_operasional: dariSen(x.sen), pesan: `${x.nomor} (${x.supplier}): ${label} menurut EATS ${dariSen(e)}, menurut Operasional ${dariSen(x.sen)}.` });
      }
    }
    // Dokumen yang hanya ada di EATS tidak didaftar satu per satu: dokumen sebelum buku dimulai memang
    // hanya punya sebagian saldonya di EATS (sisanya di saldo awal). Bedanya terlihat di saldo akun.
    return dicek;
  };
  const invoiceDicek = dokumen(posisi.utang, akun.utang_usaha, "cek_invoice_supplier", "sisa hutang");
  const invoiceBeda = beda.length;
  const penerimaanDicek = dokumen(posisi.belum, akun.hutang_belum_ditagih, "cek_penerimaan_barang", "belum ditagih");
  return {
    ringkas: { invoice_dicek: invoiceDicek, invoice_beda: invoiceBeda, penerimaan_dicek: penerimaanDicek, penerimaan_beda: beda.length - invoiceBeda },
    beda,
    saldo: {
      utang_usaha: banding(saldo(akun.utang_usaha, "kredit"), jumlah(posisi.utang)),
      belum_ditagih: banding(saldo(akun.hutang_belum_ditagih, "kredit"), jumlah(posisi.belum)),
      ...(posisi.persediaan
        ? {
            persediaan_bahan_baku: banding(saldo(akun.persediaan_bahan_baku, "debit"), posisi.persediaan.bahan_baku),
            persediaan_packaging: banding(saldo(akun.persediaan_packaging, "debit"), posisi.persediaan.packaging),
          }
        : {}),
    },
  };
}

/** Daftar rincian posisi untuk layar (teks rupiah), urut tanggal. */
export const daftarPosisi = (peta) =>
  [...peta]
    .map(([id, x]) => ({ id, nomor: x.nomor, supplier: x.supplier, tanggal: x.tanggal, nilai: dariSen(x.sen), url_operasional: x.url_operasional }))
    .sort((a, b) => a.tanggal.localeCompare(b.tanggal) || a.nomor.localeCompare(b.nomor));

export const jumlahPosisi = (peta) => dariSen(jumlah(peta));
