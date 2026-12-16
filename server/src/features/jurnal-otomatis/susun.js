// Menyusun jurnal otomatis dari kejadian Operasional (spec §5.3). Fungsi murni: tidak membaca database
// dan tidak memanggil jaringan, jadi sinkron sungguhan dan pratinjau memakai hitungan yang persis sama.
//
// Pasangan jurnal (lini bisnis = segmen; baris Kas & Bank tanpa lini bisnis, seperti formulir Kas & Bank,
// supaya Arus Kas per lini bisnis membaca baris lawannya):
//   Tagihan        D Piutang Usaha (total), Diskon Penjualan   K Penjualan, Pendapatan Ongkir, Pendapatan Lain-lain
//   Retur          D Retur Penjualan                           K Piutang Usaha
//   Pembayaran     D Kas/Bank                                  K Piutang Usaha
//   Pengembalian   D Piutang Usaha                             K Kas/Bank
//   Pindah dokumen D Piutang Usaha (dokumen asal)              K Piutang Usaha (dokumen tujuan)
//   Invoice tanpa CO (pembayaran yang dikonfirmasi; bukan piutang, kontrak bagian 15)
//                  D Kas/Bank                                  K Penjualan (tanpa lini bisnis)
import { dariSen } from "../../shared/uang.js";
import { namaTipeAkun } from "../akun/tipe-akun.js";

export const LABEL_AKUN = {
  piutang: "Piutang Usaha",
  penjualan: "Penjualan",
  diskon: "Diskon Penjualan",
  ongkir: "Pendapatan Ongkir",
  lainnya: "Pendapatan Lain-lain",
  retur: "Retur Penjualan",
  kas_tunai: "Kas (tunai)",
  // Pembelian (rancangan "Pembelian di EATS", migrasi 009).
  persediaan_bahan_baku: "Persediaan Bahan Baku",
  persediaan_packaging: "Persediaan Packaging",
  beban_kebersihan: "Beban Bahan Kebersihan",
  hutang_belum_ditagih: "Hutang Pembelian Belum Ditagih",
  utang_usaha: "Utang Usaha (supplier)",
  ongkir_pembelian: "Ongkos Kirim Pembelian",
  diskon_pembelian: "Diskon Pembelian",
  lainnya_pembelian: "Biaya Lain Pembelian",
  hpp: "Harga Pokok Penjualan (HPP)",
};
export const KUNCI_AKUN = Object.keys(LABEL_AKUN);
/** Kunci pemetaan pembelian: baru ada di database setelah migrasi 009 dipasang. */
export const KUNCI_PEMBELIAN = [
  "persediaan_bahan_baku",
  "persediaan_packaging",
  "beban_kebersihan",
  "hutang_belum_ditagih",
  "utang_usaha",
  "ongkir_pembelian",
  "diskon_pembelian",
  "lainnya_pembelian",
  "hpp",
];
/** Tipe akun yang boleh dipakai untuk setiap kunci pemetaan (diperiksa saat menyimpan DAN saat menyusun). */
export const TIPE_BOLEH = {
  piutang: ["piutang_usaha"],
  penjualan: ["pendapatan"],
  diskon: ["pendapatan"],
  ongkir: ["pendapatan"],
  lainnya: ["pendapatan", "pendapatan_lainnya"],
  retur: ["pendapatan"],
  kas_tunai: ["kas_bank"],
  persediaan_bahan_baku: ["persediaan"],
  persediaan_packaging: ["persediaan"],
  beban_kebersihan: ["beban", "beban_pokok_penjualan", "beban_lainnya"],
  hutang_belum_ditagih: ["liabilitas_jangka_pendek", "utang_usaha"],
  utang_usaha: ["utang_usaha"],
  ongkir_pembelian: ["beban", "beban_pokok_penjualan"],
  diskon_pembelian: ["beban_pokok_penjualan", "pendapatan_lainnya"],
  lainnya_pembelian: ["beban", "beban_pokok_penjualan", "beban_lainnya"],
  hpp: ["beban_pokok_penjualan"],
};
const TIPE_KAS_BANK = ["kas_bank"];
const URUTAN_JENIS = { tagihan: 1, retur: 2, pembayaran: 3, pengembalian: 4, pindah_dokumen: 5, invoice_tanpa_co: 6 };
const TEMPAT_PEMETAAN = "Pengaturan › Pemetaan Operasional";

export const baris = (akun_id, debit, kredit, { departemen_id = null, catatan = "", otomatis = false, dokumen = null } = {}) => ({
  akun_id,
  debit,
  kredit,
  departemen_id,
  catatan,
  otomatis,
  dokumen_operasional_id: dokumen,
});

/**
 * @param k hasil bacaKejadian
 * @param {{ mulaiBuku: string, pemetaan: object }} opsi
 *   mulaiBuku: kejadian sebelum tanggal ini tidak dijurnal (tagihan dokumen lama juga tidak);
 *   pemetaan: bentuk dari muatPemetaan (pemetaan.service.js)
 * @returns {{ jurnal: object[], masalah: string[], peringatan: object[] }}
 */
export function susunJurnalOtomatis(k, { mulaiBuku, pemetaan }) {
  const masalah = new Set();
  const jurnal = [];
  const { akun, lini, kasBank } = buatPemakai(pemetaan, masalah);

  // Kejadian bernilai nol (misalnya Nota Retur barang gratis) tidak punya baris, jadi tidak menjadi jurnal:
  // jurnal tanpa rincian ditolak database dan akan menghentikan seluruh sinkron.
  const tambah = (x, jenis, isi) => {
    const barisBernilai = isi.baris.filter((b) => b.debit > 0n || b.kredit > 0n);
    if (!barisBernilai.length) return;
    jurnal.push({ jenis, kejadian_id: x.id, nomor: x.nomor, tanggal: x.tanggal, url_operasional: x.url_operasional, ...isi, baris: barisBernilai });
  };
  return susunPenjualan(k, { mulaiBuku, akun, lini, kasBank, tambah, jurnal, masalah });
}

/**
 * Pemakai akun pemetaan, dipakai jurnal penjualan dan pembelian. Masalah (akun belum diatur, nonaktif, akun
 * induk, tipe salah, rekening belum dipasangkan) dikumpulkan di `masalah` (Set) dan menghentikan sinkron.
 */
export function buatPemakai(pemetaan, masalah) {
  // Akun pemetaan bisa berubah sesudah disimpan (dinonaktifkan, diberi sub akun, atau tipenya diganti
  // selama belum dipakai), jadi diperiksa lagi setiap kali dipakai.
  const pakai = (id, label, tipeBoleh) => {
    if (!id) {
      masalah.add(`Akun untuk ${label} belum diatur di ${TEMPAT_PEMETAAN}.`);
      return null;
    }
    const info = pemetaan.akunInfo.get(id);
    if (info && (info.nonaktif || info.punya_anak)) {
      masalah.add(`Akun ${info.kode} ${info.nama} untuk ${label} tidak bisa dipakai (nonaktif atau akun induk). Ganti di ${TEMPAT_PEMETAAN}.`);
    } else if (info && !tipeBoleh.includes(info.tipe)) {
      masalah.add(`Akun ${info.kode} ${info.nama} untuk ${label} tidak bisa dipakai: tipenya ${namaTipeAkun(info.tipe)}. Ganti di ${TEMPAT_PEMETAAN}.`);
    }
    return id;
  };
  const akun = (kunci) => pakai(pemetaan.akun[kunci], LABEL_AKUN[kunci], TIPE_BOLEH[kunci]);
  const lini = (segmen) => (segmen ? (pemetaan.segmen[segmen] ?? null) : null);

  /** Akun Kas & Bank: tunai → Kas; tanpa rekening (data lama) → rekening utama; transfer → pemetaan rekening. */
  const kasBank = (metode, rek) => {
    if (metode === "tunai") return akun("kas_tunai");
    if (!rek) return pakai(pemetaan.rekeningUtama, "Rekening utama", TIPE_KAS_BANK);
    const label = `Rekening ${rek.bank} nomor akhir ${rek.nomor_akhir}`;
    const eksplisit = pemetaan.rekening.get(rek.id);
    if (eksplisit) return pakai(eksplisit, label, TIPE_KAS_BANK);
    const bank = rek.bank.trim().toLowerCase();
    const cocok = pemetaan.akunBank.filter((a) => a.bank_nama.trim().toLowerCase() === bank && a.nomor_rekening_akhir === rek.nomor_akhir);
    if (cocok.length === 1) return pakai(cocok[0].id, label, TIPE_KAS_BANK);
    masalah.add(`${label} dari Operasional belum dipasangkan ke akun Kas & Bank. Atur di ${TEMPAT_PEMETAAN}.`);
    return null;
  };
  return { pakai, akun, lini, kasBank };
}

function susunPenjualan(k, { mulaiBuku, akun, lini, kasBank, tambah, jurnal, masalah }) {
  for (const t of k.tagihan) {
    if (t.batal_at || t.tanggal < mulaiBuku) continue;
    const dep = { departemen_id: lini(t.segmen) };
    const isi = [baris(akun("piutang"), t.total, 0n, { ...dep, dokumen: t.dokumen.id })];
    if (t.diskon > 0n) isi.push(baris(akun("diskon"), t.diskon, 0n, dep));
    if (t.nilai_barang > 0n) isi.push(baris(akun("penjualan"), 0n, t.nilai_barang, dep));
    for (const b of t.biaya_tambahan) if (b.nilai > 0n) isi.push(baris(akun(b.kode), 0n, b.nilai, { ...dep, catatan: b.nama }));
    tambah(t, "tagihan", { keterangan: `Penjualan ${t.nomor} ke ${t.customer.nama}`, baris: isi });
  }

  for (const r of k.retur) {
    if (r.batal_at || r.tanggal < mulaiBuku) continue;
    const dep = { departemen_id: lini(r.segmen) };
    tambah(r, "retur", {
      keterangan: `Retur ${r.nomor} untuk ${r.dokumen.nomor} (${r.customer.nama})`,
      baris: [baris(akun("retur"), r.nilai, 0n, dep), baris(akun("piutang"), 0n, r.nilai, { ...dep, dokumen: r.dokumen.id })],
    });
  }

  for (const p of k.pembayaran) {
    if (p.status !== "dikonfirmasi" || p.tanggal < mulaiBuku || p.metode === "pindah_dokumen") continue;
    tambah(p, "pembayaran", {
      keterangan: `Pembayaran ${p.dokumen.nomor} dari ${p.customer.nama}`,
      baris: [
        baris(kasBank(p.metode, p.rekening), p.jumlah, 0n, { otomatis: true }),
        baris(akun("piutang"), 0n, p.jumlah, { departemen_id: lini(p.segmen), dokumen: p.dokumen.id }),
      ],
    });
  }

  const pembayaranPerId = new Map(k.pembayaran.map((p) => [p.id, p]));
  for (const x of k.pengembalian) {
    if (x.batal_at || x.tanggal < mulaiBuku) continue;
    if (x.metode === "pindah_dokumen") {
      const tujuan = pembayaranPerId.get(x.pasangan_id);
      if (!tujuan) {
        masalah.add(`Pasangan pindah dokumen ${x.dokumen.nomor} tidak ditemukan.`);
        continue;
      }
      tambah(x, "pindah_dokumen", {
        keterangan: `Pindah uang ${x.dokumen.nomor} ke ${tujuan.dokumen.nomor} (${x.customer.nama})`,
        baris: [
          baris(akun("piutang"), x.jumlah, 0n, { departemen_id: lini(x.segmen), dokumen: x.dokumen.id }),
          baris(akun("piutang"), 0n, x.jumlah, { departemen_id: lini(tujuan.segmen), dokumen: tujuan.dokumen.id }),
        ],
      });
      continue;
    }
    tambah(x, "pengembalian", {
      keterangan: `Pengembalian uang ${x.dokumen.nomor} ke ${x.customer.nama}`,
      baris: [
        baris(akun("piutang"), x.jumlah, 0n, { departemen_id: lini(x.segmen), dokumen: x.dokumen.id }),
        baris(kasBank(x.metode, x.rekening), 0n, x.jumlah, { otomatis: true }),
      ],
    });
  }

  for (const p of k.pembayaran_invoice_tanpa_co ?? []) {
    if (p.tanggal < mulaiBuku) continue;
    tambah(p, "invoice_tanpa_co", {
      keterangan: `Penjualan ${p.nomor} (invoice tanpa CO) dari ${p.customer.nama}`,
      baris: [baris(kasBank(p.metode, p.rekening), p.jumlah, 0n, { otomatis: true }), baris(akun("penjualan"), 0n, p.jumlah)],
    });
  }

  jurnal.sort(
    (a, b) =>
      a.tanggal.localeCompare(b.tanggal) ||
      URUTAN_JENIS[a.jenis] - URUTAN_JENIS[b.jenis] ||
      a.nomor.localeCompare(b.nomor) ||
      a.kejadian_id.localeCompare(b.kejadian_id),
  );
  return { jurnal, masalah: [...masalah], peringatan: peringatanDokumenBatal(k, mulaiBuku) };
}

/** Dokumen yang dibatalkan tetapi uang klien masih tersisa: piutang customer menjadi minus (spec §5.3). */
function peringatanDokumenBatal(k, mulaiBuku) {
  const per = new Map();
  const catat = (x, sen) => {
    if (!x.dokumen.batal_at || x.tanggal < mulaiBuku) return;
    const ada = per.get(x.dokumen.id) ?? { nomor: x.dokumen.nomor, url_operasional: x.url_operasional, customer: x.customer.nama, sen: 0n };
    ada.sen += sen;
    per.set(x.dokumen.id, ada);
  };
  for (const p of k.pembayaran) if (p.status === "dikonfirmasi") catat(p, p.jumlah);
  for (const x of k.pengembalian) if (!x.batal_at) catat(x, -x.jumlah);
  return [...per.values()]
    .filter((d) => d.sen > 0n)
    .map((d) => ({ jenis: "dokumen_batal_dibayar", nomor: d.nomor, url_operasional: d.url_operasional, customer: d.customer, jumlah: dariSen(d.sen) }));
}

/**
 * Cek silang per dokumen (spec §5.3): tagihan − retur − (bayar − kembali) menurut jurnal EATS harus sama
 * dengan sisa piutang dokumen itu menurut Operasional. Hanya dokumen yang tagihannya mulai `mulaiBuku`.
 */
export function cekDokumen(jurnal, k, { mulaiBuku, akunPiutang }) {
  const tagihan = new Map(k.tagihan.filter((t) => !t.batal_at && t.tanggal >= mulaiBuku).map((t) => [t.id, t]));
  const menurutEats = new Map();
  for (const j of jurnal) {
    for (const b of j.baris) {
      if (b.akun_id !== akunPiutang || !b.dokumen_operasional_id) continue;
      menurutEats.set(b.dokumen_operasional_id, (menurutEats.get(b.dokumen_operasional_id) ?? 0n) + b.debit - b.kredit);
    }
  }
  const hasil = [];
  for (const c of k.cek_dokumen) {
    const t = tagihan.get(c.id_dokumen);
    if (!t) continue;
    const eats = menurutEats.get(c.id_dokumen) ?? 0n;
    const operasional = c.sisa - c.harus_dikembalikan;
    if (eats !== operasional) {
      hasil.push({
        jenis: "cek_dokumen",
        nomor: c.nomor_dokumen || t.nomor,
        url_operasional: t.url_operasional,
        menurut_eats: dariSen(eats),
        menurut_operasional: dariSen(operasional),
      });
    }
  }
  return hasil;
}
