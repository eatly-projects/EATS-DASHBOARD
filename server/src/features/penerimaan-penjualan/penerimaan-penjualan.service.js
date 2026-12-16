// Penjualan › Penerimaan Penjualan (permintaan Lutfi dan Finance, 3 Desember 2026): daftar semua invoice
// klien dari /piutang aplikasi Operasional, termasuk yang lunas dan invoice tanpa CO, beserta yang sudah
// dibayar dan sisanya. Baca-saja: invoice dan pembayaran tetap diinput di Operasional.
// Rencana: docs/superpowers/plans/2026-12-03-penerimaan-penjualan.md. Kontrak: INTEGRASI-EAATS.md bagian
// 3–5 dan 17 (§105).
//
// - Outstanding = `sisa_rp` Operasional (tagihan − retur − pembayaran bersih), keputusan Lutfi 3 Des.
// - Kolom §105 hanya menambah. Operasional yang belum memuatnya tetap terbaca: kolomnya kosong ("—").
// - Invoice kertas belum dikirim = nilai invoice kalau `hardcopy_dikirim_at` kosong (Operasional baru mengisinya
//   kalau SEMUA invoice dokumen itu sudah dikirim), 0 kalau sudah, null kalau Operasional belum mengirim kolomnya.
// - Brand: kolom `brand` (§106) kalau ada; kalau belum, dari `brands`.
import { AppError } from "../../shared/http.js";
import { dariSen, keSen } from "../../shared/uang.js";
import { bacaDokumen, tautanAman } from "../umur-piutang/umur-piutang.service.js";

const KOLOM = ["total", "retur", "dibayar", "dikembalikan", "outstanding", "harus_dikembalikan"];

const tidakDikenali = () => new AppError(502, "OPERASIONAL_TIDAK_DIKENALI", "Isi data invoice dari Operasional tidak bisa dibaca.");
const pastikan = (syarat) => {
  if (!syarat) throw tidakDikenali();
};
const teks = (v) => typeof v === "string" && v.trim().length > 0;
const tanggalSah = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));
const tanggalAtauNull = (v) => {
  pastikan(v == null || tanggalSah(v));
  return v ?? null;
};
/** Kolom daftar §105: tidak ada = [], ada = harus berupa daftar. */
const daftar = (v) => {
  pastikan(v == null || Array.isArray(v));
  return v ?? [];
};

function keteranganBayar(p) {
  if (p.metode === "tunai") return "Tunai";
  if (p.metode === "pindah_dokumen") return "Pindahan dari dokumen lain";
  if (p.rekening) {
    pastikan(typeof p.rekening === "object" && teks(p.rekening.bank));
    return p.rekening.nomor_akhir ? `${p.rekening.bank} nomor akhir ${p.rekening.nomor_akhir}` : p.rekening.bank;
  }
  return p.metode === "transfer" ? "Transfer" : "Pembayaran lama";
}

function bacaPembayaran(v) {
  if (v === undefined) return null;
  return daftar(v).map((p) => {
    pastikan(p && typeof p === "object" && tanggalSah(p.tanggal) && Number.isInteger(p.jumlah_rp) && p.jumlah_rp >= 0);
    return { tanggal: p.tanggal, jumlah: dariSen(keSen(String(p.jumlah_rp))), keterangan: keteranganBayar(p) };
  });
}

function bacaBrand(b) {
  if (teks(b.brand)) return b.brand.trim();
  const brands = daftar(b.brands).filter(teks);
  return brands.length ? brands.join(" + ") : null;
}

function bacaBaris(b) {
  const { uang } = bacaDokumen(b);
  const invoice = daftar(b.invoice).map((i) => {
    pastikan(i && teks(i.nomor) && tanggalSah(i.tanggal));
    return { nomor: i.nomor, tanggal: i.tanggal };
  });
  const adaInvoice = b.jenis_dokumen !== "co" || !("nomor_invoice" in b) || teks(b.nomor_invoice);
  const hardcopy = tanggalAtauNull(b.hardcopy_dikirim_at);
  const nilai = {
    total: uang.total_tagihan,
    retur: uang.total_retur,
    dibayar: uang.dibayar,
    dikembalikan: uang.dikembalikan,
    outstanding: uang.sisa,
    harus_dikembalikan: uang.harus_dikembalikan,
  };
  const belumKirim = !("hardcopy_dikirim_at" in b) ? null : hardcopy ? 0n : nilai.total;
  const poKlien = b.po_klien != null ? daftar(b.po_klien).map((p) => p?.nomor).filter(teks) : teks(b.nomor_po_klien) ? [b.nomor_po_klien] : [];
  const c = b.customer ?? {};
  return {
    nilai,
    belumKirim,
    baris: {
      kunci: `${b.jenis_dokumen}-${b.id_dokumen}`,
      jenis_dokumen: b.jenis_dokumen,
      nomor_invoice: teks(b.nomor_invoice) ? b.nomor_invoice : b.nomor_dokumen,
      nomor_dokumen: b.nomor_dokumen,
      ada_invoice: adaInvoice,
      invoice_lain: invoice.filter((i) => i.nomor !== b.nomor_invoice),
      po_klien: poKlien,
      brand: bacaBrand(b),
      pelanggan: { kode: c.kode ?? null, nama: String(c.nama ?? "").trim() || "Tanpa nama" },
      tanggal_invoice: tanggalAtauNull(b.tanggal_invoice) ?? b.tanggal_dokumen,
      jatuh_tempo: b.jatuh_tempo ?? null,
      ...Object.fromEntries(KOLOM.map((k) => [k, dariSen(nilai[k])])),
      status: b.status,
      pembayaran: bacaPembayaran(b.pembayaran),
      hardcopy_dikirim_at: hardcopy,
      belum_kirim: belumKirim === null ? null : dariSen(belumKirim),
      url_operasional: tautanAman(b.url_operasional),
      url_terkait: daftar(b.url_terkait)
        .filter((u) => u && teks(u.label) && tautanAman(u.url))
        .map((u) => ({ label: u.label, url: u.url })),
    },
  };
}

/** @param {object} data objek `data` /piutang Operasional apa adanya */
export function susunPenerimaan(data) {
  const sumber = [...data.baris, ...daftar(data.invoice_tanpa_co)];
  const total = Object.fromEntries(KOLOM.map((k) => [k, 0n]));
  let belumKirim = sumber.length ? 0n : null;
  const baris = sumber.map((b) => {
    const r = bacaBaris(b);
    for (const k of KOLOM) total[k] += r.nilai[k];
    belumKirim = r.belumKirim === null || belumKirim === null ? null : belumKirim + r.belumKirim;
    return r.baris;
  });
  baris.sort((a, b) => b.tanggal_invoice.localeCompare(a.tanggal_invoice) || b.nomor_invoice.localeCompare(a.nomor_invoice));

  return {
    diperbarui: data.generated_at,
    hari_ini: data.hari_ini_jakarta ?? null,
    baris,
    total: {
      jumlah_invoice: baris.length,
      ...Object.fromEntries(KOLOM.map((k) => [k, dariSen(total[k])])),
      belum_kirim: belumKirim === null ? null : dariSen(belumKirim),
    },
  };
}
