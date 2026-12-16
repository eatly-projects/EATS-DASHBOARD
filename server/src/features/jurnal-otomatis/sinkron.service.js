// Sinkron jurnal otomatis dari aplikasi Operasional ke Buku Besar (spec §5.3, rencana Tahap 4 Task 5).
//
// Alurnya:
//   1. Tandai satu sinkron "berjalan" (paling banyak satu; yang macet > 15 menit diambil alih).
//   2. Sebelum buku dimulai: selesai tanpa memanggil Operasional.
//   3. Ambil semua kejadian sejak awal buku sampai hari ini (dipotong per 366 hari).
//      Blok cek Operasional gagal → berhenti, jurnal lama dibiarkan.
//   4. Susun jurnal (susun.js). Ada masalah (pemetaan, pasangan) → berhenti, jurnal lama dibiarkan.
//   5. Bandingkan sidik setiap bulan dengan jurnal tersimpan. Bulan yang berbeda dihapus lalu ditulis
//      ulang utuh dalam SATU transaksi database, termasuk bulan terkunci. Setiap bulan yang ditulis ulang
//      masuk Log Aktivitas; bulan terkunci juga memunculkan pemberitahuan sampai ditandai sudah dibaca.
//
// Jawaban /kejadian selalu lengkap (diubah_sejak tidak menyaring), jadi hitungan ulang dari jawaban
// penuh + perbandingan sidik memberi hasil yang sama dengan "tulis kalau berubah", dan perubahan
// pemetaan di EATS ikut terbawa.
import { dalamTransaksi, pool } from "../../shared/db/pool.js";
import { AppError, galat } from "../../shared/http.js";
import { catatLog } from "../../shared/log/log.js";
import { bulanTahun, tanggalPanjang } from "../../shared/format.js";
import { dariSen, keSen, rupiahTeks } from "../../shared/uang.js";
import { pastikanId } from "../akses-grup/akses-grup.service.js";
import { hariIni as hariIniJakarta } from "../penomoran/penomoran.service.js";
import { ambilOperasional } from "../operasional/operasional.klien.js";
import { bacaKejadian, gabungPotongan } from "./kejadian.baca.js";
import { catatRekeningTerlihat, muatPemetaan } from "./pemetaan.service.js";
import { cekDokumen, susunJurnalOtomatis } from "./susun.js";
import { bacaPembelian } from "../pembelian/pembelian.baca.js";
import { adaPembelian, hitungPembelian } from "../pembelian/pembelian.jurnal.js";

export const NAMA_JENIS = {
  tagihan: "Penjualan",
  retur: "Retur",
  pembayaran: "Pembayaran",
  pengembalian: "Pengembalian uang",
  pindah_dokumen: "Pindah uang",
  invoice_tanpa_co: "Penjualan tanpa CO",
  penerimaan_barang: "Barang diterima",
  belanja_tunai: "Belanja tunai",
  invoice_supplier: "Invoice supplier",
  koreksi_invoice_supplier: "Koreksi invoice supplier",
  pembayaran_supplier: "Bayar supplier",
  retur_pembelian: "Retur pembelian",
  pengembalian_supplier: "Uang kembali dari supplier",
  hpp_bulanan: "HPP bulanan",
};
const PELAKU_MALAM = { pengguna: { id: null, nama: "Sinkron otomatis setiap malam", email: "" }, ip: "" };
const HARI = 24 * 60 * 60 * 1000;
const UKURAN = 50;

const tambahHari = (t, n) => new Date(Date.parse(`${t}T00:00:00Z`) + n * HARI).toISOString().slice(0, 10);
const akhirBulan = (bulan) => {
  const [t, b] = bulan.split("-").map(Number);
  return new Date(Date.UTC(t, b, 0)).toISOString().slice(0, 10);
};

/** Rentang [dari, sampai] dipotong supaya setiap potongan paling panjang 366 hari (termasuk kedua ujung). */
export function potongRentang(dari, sampai) {
  const hasil = [];
  for (let awal = dari; awal <= sampai; ) {
    const batas = tambahHari(awal, 365);
    const akhir = batas < sampai ? batas : sampai;
    hasil.push({ dari: awal, sampai: akhir });
    awal = tambahHari(akhir, 1);
  }
  return hasil;
}

/** Bulan 'YYYY-MM' dari bulan `dari` sampai bulan `sampai`. */
export function daftarBulan(dari, sampai) {
  const hasil = [];
  let [t, b] = dari.slice(0, 7).split("-").map(Number);
  for (;;) {
    const k = `${t}-${String(b).padStart(2, "0")}`;
    if (k > sampai.slice(0, 7)) return hasil;
    hasil.push(k);
    b += 1;
    if (b > 12) {
      b = 1;
      t += 1;
    }
  }
}

/** Semua kejadian di [dari, sampai], gabungan beberapa potongan. Tanpa cadangan: sinkron tidak memakai data lama. */
export async function ambilKejadianRentang(dari, sampai) {
  const potongan = [];
  const cekGagal = new Set();
  for (const r of potongRentang(dari, sampai)) {
    const { data, cekGagal: gagal } = await ambilOperasional("kejadian", { query: r, cadangan: false });
    potongan.push(data);
    for (const nama of gagal) cekGagal.add(nama);
  }
  return { data: gabungPotongan(potongan), cekGagal: [...cekGagal] };
}

/**
 * Kejadian untuk membukukan [mulai, sampai]: seperti ambilKejadianRentang, ditambah data PEMBELIAN 366 hari
 * sebelum `mulai`. Operasional menyaring invoice supplier menurut tanggal barang diterima, jadi invoice
 * bertanggal di dalam buku untuk barang yang diterima sebelum buku dimulai hanya ada di rentang sebelumnya;
 * begitu juga stok opname akhir bulan sebelum buku (untuk HPP bulan pertama). Penjualan sebelum `mulai`
 * tidak diambil. Rentang utama dipanggil paling akhir.
 */
export async function ambilKejadianBuku(mulai, sampai) {
  const sebelum = await ambilKejadianRentang(tambahHari(mulai, -366), tambahHari(mulai, -1));
  const utama = await ambilKejadianRentang(mulai, sampai);
  const lalu = { generated_at: utama.data.generated_at, ...Object.fromEntries(DAFTAR_PEMBELIAN_LALU.map((k) => [k, sebelum.data[k]]).filter(([, v]) => Array.isArray(v))) };
  return { data: gabungPotongan([utama.data, lalu]), cekGagal: [...new Set([...sebelum.cekGagal, ...utama.cekGagal])] };
}
const DAFTAR_PEMBELIAN_LALU = ["penerimaan_barang", "invoice_supplier", "koreksi_invoice_supplier", "retur_pembelian", "nilai_persediaan", "cek_invoice_supplier"];

/** Baca → catat rekening yang terlihat → muat pemetaan → susun → cek per dokumen. Dipakai sinkron dan pratinjau. */
export async function hitungJurnal(data, mulaiBuku) {
  const k = bacaKejadian(data);
  const pb = adaPembelian(data) ? bacaPembelian(data) : null;
  await catatRekeningTerlihat(pool, new Map([...k.rekening, ...(pb?.rekening ?? [])]));
  const pemetaan = await muatPemetaan();
  const hasil = susunJurnalOtomatis(k, { mulaiBuku, pemetaan });
  const beli = hitungPembelian(data, { mulaiBuku, pemetaan });
  const peringatan = [...hasil.peringatan, ...cekDokumen(hasil.jurnal, k, { mulaiBuku, akunPiutang: pemetaan.akun.piutang }), ...beli.peringatan];
  return {
    k,
    pemetaan,
    jurnal: [...hasil.jurnal, ...beli.jurnal],
    masalah: [...hasil.masalah, ...beli.masalah.filter((m) => !hasil.masalah.includes(m))],
    peringatan,
    pembelian: beli,
  };
}

const kelompokBulan = (jurnal) => {
  const per = new Map();
  for (const j of jurnal) {
    const b = j.tanggal.slice(0, 7);
    if (!per.has(b)) per.set(b, []);
    per.get(b).push(j);
  }
  return per;
};
const urutJurnal = (a, b) => a.tanggal.localeCompare(b.tanggal) || a.jenis.localeCompare(b.jenis) || a.kejadian_id.localeCompare(b.kejadian_id);
const isiKanonik = (j) => [
  j.jenis,
  j.kejadian_id,
  j.nomor,
  j.tanggal,
  j.keterangan,
  j.url_operasional ?? null,
  j.baris.map((b) => [b.akun_id, String(b.debit), String(b.kredit), b.departemen_id ?? null, b.catatan ?? "", Boolean(b.otomatis), b.dokumen_operasional_id ?? null]),
];

/** Bagian yang mengubah angka pembukuan: tanpa nomor, keterangan, tautan, dan catatan. */
const isiUang = (j) => [
  j.jenis,
  j.kejadian_id,
  j.tanggal,
  j.baris.map((b) => [b.akun_id, String(b.debit), String(b.kredit), b.departemen_id ?? null, Boolean(b.otomatis), b.dokumen_operasional_id ?? null]),
];

/**
 * Sidik per bulan: isi kanonik semua jurnal bulan itu. Bulan tanpa jurnal tidak punya sidik.
 * `isi` = isiKanonik (semua kolom; menentukan bulan ditulis ulang) atau isiUang (hanya angka; menentukan
 * pemberitahuan bulan terkunci, supaya ganti nama customer atau alamat tidak dianggap perubahan angka).
 */
export function sidikBulan(jurnal, isi = isiKanonik) {
  return new Map([...kelompokBulan(jurnal)].map(([b, daftar]) => [b, JSON.stringify([...daftar].sort(urutJurnal).map(isi))]));
}

/** Jurnal otomatis yang tersimpan di [dari, sampai], dalam bentuk yang sama dengan hasil susun. */
async function muatTersimpan(db, dari, sampai) {
  const { rows } = await db.query(
    `select j.id, j.kejadian_jenis, j.kejadian_id, j.nomor, to_char(j.tanggal, 'YYYY-MM-DD') as tanggal, j.keterangan,
            j.url_operasional, b.akun_id, b.debit::text as debit, b.kredit::text as kredit, b.departemen_id, b.catatan,
            b.otomatis, b.dokumen_operasional_id
       from jurnal j join jurnal_baris b on b.jurnal_id = j.id
      where j.tipe = 'operasional' and j.tanggal between $1 and $2
      order by j.id, b.urutan`,
    [dari, sampai],
  );
  const per = new Map();
  for (const r of rows) {
    if (!per.has(r.id)) {
      per.set(r.id, {
        jenis: r.kejadian_jenis,
        kejadian_id: r.kejadian_id,
        nomor: r.nomor,
        tanggal: r.tanggal,
        keterangan: r.keterangan,
        url_operasional: r.url_operasional,
        baris: [],
      });
    }
    per.get(r.id).baris.push({
      akun_id: r.akun_id,
      debit: keSen(r.debit),
      kredit: keSen(r.kredit),
      departemen_id: r.departemen_id,
      catatan: r.catatan,
      otomatis: r.otomatis,
      dokumen_operasional_id: r.dokumen_operasional_id,
    });
  }
  return [...per.values()];
}

async function tulisJurnal(db, j) {
  const total = j.baris.reduce((s, b) => s + b.debit, 0n);
  const { rows } = await db.query(
    `insert into jurnal (tipe, nomor, tanggal, keterangan, status, total, kejadian_jenis, kejadian_id, url_operasional)
     values ('operasional', $1, $2, $3, 'disetujui', $4, $5, $6, $7) returning id`,
    [j.nomor, j.tanggal, j.keterangan, dariSen(total), j.jenis, j.kejadian_id, j.url_operasional],
  );
  const nilai = [];
  const tempat = j.baris.map((b, i) => {
    nilai.push(rows[0].id, i + 1, b.akun_id, dariSen(b.debit), dariSen(b.kredit), b.departemen_id, b.catatan, b.otomatis, b.dokumen_operasional_id);
    const o = i * 9;
    return `($${o + 1}, $${o + 2}, $${o + 3}, $${o + 4}, $${o + 5}, $${o + 6}, $${o + 7}, $${o + 8}, $${o + 9})`;
  });
  await db.query(
    `insert into jurnal_baris (jurnal_id, urutan, akun_id, debit, kredit, departemen_id, catatan, otomatis, dokumen_operasional_id)
     values ${tempat.join(", ")}`,
    nilai,
  );
}

/**
 * Perbedaan satu bulan per dokumen ("Penjualan 01/boomboo/I/2027"), untuk Log Aktivitas dan pemberitahuan.
 * Nilai = jumlah debit jurnalnya. Isi berubah tanpa nilai berubah (misalnya akun diganti) tetap dicatat.
 */
function bandingkan(lama, baru) {
  const ringkas = (daftar) => {
    const per = new Map();
    for (const j of daftar) {
      const label = `${NAMA_JENIS[j.jenis]} ${j.nomor}`;
      const ada = per.get(label) ?? { sen: 0n, isi: [], url: j.url_operasional };
      ada.sen += j.baris.reduce((s, b) => s + b.debit, 0n);
      ada.isi.push(JSON.stringify(isiUang(j)));
      per.set(label, ada);
    }
    for (const v of per.values()) v.isi = v.isi.sort().join("|");
    return per;
  };
  const a = ringkas(lama);
  const b = ringkas(baru);
  const teks = (x) => (x ? rupiahTeks(dariSen(x.sen)) : "—");
  const hasil = [];
  for (const label of [...new Set([...a.keys(), ...b.keys()])].sort()) {
    const x = a.get(label);
    const y = b.get(label);
    if (x && y && x.isi === y.isi) continue;
    const sama = x && y && x.sen === y.sen;
    hasil.push({ label, sebelum: teks(x), sesudah: sama ? `${teks(y)} (akun atau lini bisnis berubah)` : teks(y), url_operasional: (y ?? x).url });
  }
  return hasil;
}

async function mulaiSinkron(cara, nama) {
  await pool.query(
    `update sinkron_operasional set hasil = 'gagal', selesai_at = now(), pesan = 'Terhenti sebelum selesai.'
      where hasil = 'berjalan' and mulai_at < now() - interval '15 minutes'`,
  );
  try {
    const { rows } = await pool.query("insert into sinkron_operasional (cara, oleh_nama, hasil) values ($1, $2, 'berjalan') returning id", [cara, nama]);
    return rows[0].id;
  } catch (e) {
    if (e.code === "23505") throw new AppError(409, "SINKRON_BERJALAN", "Sinkron sedang berjalan. Tunggu sampai selesai, lalu coba lagi.");
    throw e;
  }
}

async function tutupSinkron(id, h) {
  await pool.query(
    `update sinkron_operasional
        set hasil = $2, selesai_at = now(), pesan = $3, bulan_ditulis = $4, masalah = $5, peringatan = $6, generated_at = $7
      where id = $1`,
    [id, h.hasil, h.pesan, h.bulan_ditulis, JSON.stringify(h.masalah), JSON.stringify(h.peringatan), h.generated_at],
  );
}

const hasilKosong = (hasil, pesan, lain = {}) => ({ hasil, pesan, bulan_ditulis: [], masalah: [], peringatan: [], generated_at: null, ...lain });

async function jalankan(id, pelaku, hariIni) {
  const { rows } = await pool.query("select to_char(mulai_periode, 'YYYY-MM-DD') as mulai from perusahaan");
  const mulai = rows[0].mulai;
  if (hariIni < mulai) {
    return hasilKosong("belum_mulai", `Buku EATS dimulai ${tanggalPanjang(mulai)}. Sebelum itu sinkron belum membukukan apa pun.`);
  }

  const { data, cekGagal } = await ambilKejadianBuku(mulai, hariIni);
  if (cekGagal.length) {
    return hasilKosong("gagal", `Cek dari Operasional tidak lolos: ${cekGagal.join(", ")}. Laporkan ke Lutfi.`, { generated_at: data.generated_at });
  }
  const h = await hitungJurnal(data, mulai);
  if (h.masalah.length) {
    return hasilKosong("gagal", "Sinkron berhenti. Bereskan masalah di bawah ini dulu, lalu sinkronkan lagi.", {
      masalah: h.masalah,
      peringatan: h.peringatan,
      generated_at: data.generated_at,
    });
  }

  const tersimpan = await muatTersimpan(pool, mulai, hariIni);
  const sidikBaru = sidikBulan(h.jurnal);
  const sidikLama = sidikBulan(tersimpan);
  const berubah = daftarBulan(mulai, hariIni).filter((b) => sidikBaru.get(b) !== sidikLama.get(b));
  const uangBaru = sidikBulan(h.jurnal, isiUang);
  const uangLama = sidikBulan(tersimpan, isiUang);
  const baruPer = kelompokBulan(h.jurnal);
  const lamaPer = kelompokBulan(tersimpan);

  if (berubah.length) {
    await dalamTransaksi(async (db) => {
      const { rows: p } = await db.query("select to_char(kunci_sampai, 'YYYY-MM-DD') as kunci from perusahaan for share");
      const kunci = p[0].kunci;
      // Hapus semua bulan yang berubah dulu, baru tulis: kejadian yang tanggalnya pindah bulan
      // tidak boleh bertemu salinan lamanya (indeks unik per kejadian).
      for (const bulan of berubah) {
        await db.query("delete from jurnal where tipe = 'operasional' and tanggal between $1 and $2", [`${bulan}-01`, akhirBulan(bulan)]);
      }
      for (const bulan of berubah) {
        const awal = `${bulan}-01`;
        for (const j of baruPer.get(bulan) ?? []) await tulisJurnal(db, j);
        const beda = bandingkan(lamaPer.get(bulan) ?? [], baruPer.get(bulan) ?? []);
        const potret = (sisi) => ({
          Bulan: bulanTahun(awal),
          ...Object.fromEntries(beda.map((x) => [x.label, x[sisi]])),
          ...(beda.length || sisi === "sebelum" ? {} : { Perubahan: "Hanya keterangan atau tautan dokumen; angkanya tetap." }),
        });
        await catatLog(db, pelaku, {
          tindakan: "ubah",
          menu: "jurnal_otomatis",
          referensi: `Jurnal otomatis ${bulanTahun(awal)}`,
          tanggalTransaksi: awal,
          sebelum: potret("sebelum"),
          sesudah: potret("sesudah"),
        });
        const angkaBerubah = uangBaru.get(bulan) !== uangLama.get(bulan) && beda.length > 0;
        if (kunci && kunci >= awal && angkaBerubah) {
          await db.query("insert into pemberitahuan_operasional (bulan, sinkron_id, ringkasan) values ($1, $2, $3)", [awal, id, JSON.stringify(beda)]);
        }
      }
    });
  }

  return {
    hasil: "berhasil",
    pesan: berubah.length ? `${berubah.length} bulan ditulis ulang: ${berubah.map((b) => bulanTahun(`${b}-01`)).join(", ")}.` : "Tidak ada yang berubah.",
    bulan_ditulis: berubah,
    masalah: [],
    peringatan: h.peringatan,
    generated_at: data.generated_at,
  };
}

/**
 * Menjalankan satu sinkron. `cara` 'tombol' (pelaku = req Express) atau 'malam' (pelaku sistem).
 * Galat Operasional (kunci, tidak terhubung, isi tidak dikenali) dicatat sebagai hasil 'gagal', bukan dilempar.
 * @returns {{ id, hasil, pesan, bulan_ditulis, masalah, peringatan, generated_at }}
 */
export async function sinkronkan({ cara, pelaku = null, hariIni = hariIniJakarta() }) {
  const p = cara === "malam" ? PELAKU_MALAM : pelaku;
  const id = await mulaiSinkron(cara, p.pengguna.nama);
  let h;
  try {
    h = await jalankan(id, p, hariIni);
  } catch (e) {
    if (!(e instanceof AppError)) console.error("[sinkron operasional]", e);
    h = hasilKosong("gagal", e instanceof AppError ? e.message : "Sinkron gagal karena kesalahan di server. Coba lagi, lalu laporkan ke Lutfi kalau masih gagal.");
  }
  await tutupSinkron(id, h);
  return { id, ...h };
}

const KOLOM_SINKRON = `id, cara, oleh_nama, mulai_at, selesai_at, hasil, pesan, bulan_ditulis, masalah, peringatan, generated_at`;

export async function statusSinkron() {
  const [{ rows: p }, { rows: terakhir }, { rows: berhasil }] = await Promise.all([
    pool.query("select to_char(mulai_periode, 'YYYY-MM-DD') as mulai, to_char(kunci_sampai, 'YYYY-MM-DD') as kunci from perusahaan"),
    pool.query(`select ${KOLOM_SINKRON} from sinkron_operasional order by id desc limit 1`),
    pool.query(`select ${KOLOM_SINKRON} from sinkron_operasional where hasil = 'berhasil' order by id desc limit 1`),
  ]);
  return { mulai_periode: p[0].mulai, kunci_sampai: p[0].kunci, terakhir: terakhir[0] ?? null, terakhir_berhasil: berhasil[0] ?? null };
}

const POLA_BULAN = /^\d{4}-(0[1-9]|1[0-2])$/;

export async function daftarJurnalOtomatis({ bulan = null, halaman = 1 }) {
  if (bulan && !POLA_BULAN.test(bulan)) throw galat.permintaan("Bulan tidak sah.");
  const syarat = bulan ? "and j.tanggal between $1 and $2" : "";
  const nilai = bulan ? [`${bulan}-01`, akhirBulan(bulan)] : [];
  const { rows: jumlah } = await pool.query(`select count(*)::int as n from jurnal j where j.tipe = 'operasional' ${syarat}`, nilai);
  const { rows } = await pool.query(
    `select j.id, j.kejadian_jenis as jenis, j.nomor, to_char(j.tanggal, 'YYYY-MM-DD') as tanggal, j.keterangan,
            j.total::text as total, j.url_operasional
       from jurnal j where j.tipe = 'operasional' ${syarat}
      order by j.tanggal desc, j.nomor, j.id
      limit ${UKURAN} offset ${(halaman - 1) * UKURAN}`,
    nilai,
  );
  return { baris: rows, jumlah: jumlah[0].n, halaman, ukuran: UKURAN };
}

export async function ambilJurnalOtomatis(id) {
  pastikanId(id, "Jurnal otomatis tidak ditemukan.");
  const { rows } = await pool.query(
    `select j.id, j.kejadian_jenis as jenis, j.nomor, to_char(j.tanggal, 'YYYY-MM-DD') as tanggal, j.keterangan,
            j.total::text as total, j.url_operasional
       from jurnal j where j.id = $1 and j.tipe = 'operasional'`,
    [id],
  );
  if (!rows[0]) throw galat.tidakAda("Jurnal otomatis tidak ditemukan.");
  const { rows: baris } = await pool.query(
    `select b.urutan, a.kode as akun_kode, a.nama as akun_nama, d.nama as departemen_nama,
            b.debit::text as debit, b.kredit::text as kredit, b.catatan
       from jurnal_baris b join akun a on a.id = b.akun_id left join departemen d on d.id = b.departemen_id
      where b.jurnal_id = $1 order by b.urutan`,
    [id],
  );
  return { ...rows[0], baris };
}

export async function daftarPemberitahuan() {
  const { rows } = await pool.query(
    `select id, to_char(bulan, 'YYYY-MM-DD') as bulan, dibuat_at, ringkasan
       from pemberitahuan_operasional where dibaca_at is null order by dibuat_at desc, id desc`,
  );
  return { jumlah: rows.length, belum_dibaca: rows.map((r) => ({ ...r, bulan_nama: bulanTahun(r.bulan) })) };
}

export async function tandaiDibaca(id, pengguna) {
  if (!/^\d{1,18}$/.test(String(id))) throw galat.tidakAda("Pemberitahuan tidak ditemukan.");
  const { rows } = await pool.query(
    `update pemberitahuan_operasional
        set dibaca_at = coalesce(dibaca_at, now()), dibaca_oleh = coalesce(dibaca_oleh, $2), dibaca_oleh_nama = coalesce(dibaca_oleh_nama, $3)
      where id = $1 returning id`,
    [id, pengguna.id, pengguna.nama],
  );
  if (!rows[0]) throw galat.tidakAda("Pemberitahuan tidak ditemukan.");
  return { id: rows[0].id };
}
