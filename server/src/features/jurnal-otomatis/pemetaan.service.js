// Pemetaan Operasional (spec §5.3 "Pemetaan akun" dan "Pemetaan rekening"): akun mana yang dipakai jurnal
// otomatis, lini bisnis (departemen) untuk setiap segmen Operasional, dan akun Kas & Bank untuk setiap
// rekening perusahaan di Operasional. Diatur di Pengaturan › Pemetaan Operasional (khusus Administrator).
import { dalamTransaksi, pool } from "../../shared/db/pool.js";
import { galat } from "../../shared/http.js";
import { catatLog } from "../../shared/log/log.js";
import { namaTipeAkun } from "../akun/tipe-akun.js";
import { SEGMEN_OPERASIONAL } from "./kejadian.baca.js";
import { KUNCI_AKUN, LABEL_AKUN, TIPE_BOLEH } from "./susun.js";
export const LABEL_SEGMEN = { maklon: "Maklon", retail: "Retail", horeca: "HORECA", modern_trade: "Modern Trade" };

const INFO_AKUN = `select a.id, a.kode, a.nama, a.tipe, a.nonaktif, a.bank_nama, a.nomor_rekening_akhir,
                          exists (select 1 from akun c where c.induk_id = a.id) as punya_anak
                     from akun a`;
const namaAkun = (a) => (a ? `${a.kode} ${a.nama}` : null);

/**
 * Pemetaan untuk susunJurnalOtomatis (bentuknya dijelaskan di susun.js).
 * akunBank = akun Kas & Bank aktif tanpa sub akun, untuk cocok otomatis bank + 4 digit terakhir.
 */
export async function muatPemetaan(db = pool) {
  const [{ rows: peta }, { rows: akun }, { rows: rekening }, { rows: perusahaan }] = await Promise.all([
    db.query("select kunci, akun_id, departemen_id from pemetaan_operasional"),
    db.query(INFO_AKUN),
    db.query("select id, akun_id from rekening_operasional"),
    db.query("select akun_rekening_utama_id from perusahaan"),
  ]);
  const kunci = new Map(peta.map((p) => [p.kunci, p]));
  return {
    // Kunci yang ada di database: kunci pembelian baru ada setelah migrasi 009.
    adaKunci: new Set(kunci.keys()),
    akun:Object.fromEntries(KUNCI_AKUN.map((k) => [k, kunci.get(k)?.akun_id ?? null])),
    akunInfo: new Map(akun.map((a) => [a.id, { kode: a.kode, nama: a.nama, tipe: a.tipe, nonaktif: a.nonaktif, punya_anak: a.punya_anak }])),
    segmen: Object.fromEntries(SEGMEN_OPERASIONAL.map((s) => [s, kunci.get(`segmen:${s}`)?.departemen_id ?? null])),
    rekeningUtama: perusahaan[0]?.akun_rekening_utama_id ?? null,
    rekening: new Map(rekening.map((r) => [r.id, r.akun_id])),
    akunBank: akun
      .filter((a) => a.tipe === "kas_bank" && !a.nonaktif && !a.punya_anak)
      .map((a) => ({ id: a.id, bank_nama: a.bank_nama, nomor_rekening_akhir: a.nomor_rekening_akhir })),
  };
}

/** Mencatat rekening yang terlihat di data Operasional. Pasangan akunnya tidak disentuh. */
export async function catatRekeningTerlihat(db, rekening) {
  for (const [id, r] of rekening) {
    await db.query(
      `insert into rekening_operasional (id, bank, nomor_akhir, terlihat_at) values ($1, $2, $3, now())
       on conflict (id) do update set bank = excluded.bank, nomor_akhir = excluded.nomor_akhir, terlihat_at = now()`,
      [id, r.bank, r.nomor_akhir],
    );
  }
}

const cocokOtomatis = (rek, akunBank) => {
  const cocok = akunBank.filter(
    (a) => a.bank_nama.trim().toLowerCase() === rek.bank.trim().toLowerCase() && a.nomor_rekening_akhir === rek.nomor_akhir,
  );
  return cocok.length === 1 ? cocok[0].id : null;
};

/** Isi layar Pengaturan › Pemetaan Operasional. */
export async function pemetaanUntukLayar() {
  const p = await muatPemetaan();
  const { rows: akun } = await pool.query(INFO_AKUN);
  const akunPer = new Map(akun.map((a) => [a.id, a]));
  const { rows: departemen } = await pool.query("select id, nama from departemen");
  const depPer = new Map(departemen.map((d) => [d.id, d.nama]));
  const { rows: rekening } = await pool.query(
    "select id, bank, nomor_akhir, akun_id, terlihat_at from rekening_operasional order by bank, nomor_akhir, id",
  );
  return {
    akun: KUNCI_AKUN.filter((k) => p.adaKunci.has(k)).map((k) => ({
      kunci: k,
      label: LABEL_AKUN[k],
      akun_id: p.akun[k],
      akun_nama: namaAkun(akunPer.get(p.akun[k])),
      tipe_boleh: TIPE_BOLEH[k],
    })),
    segmen: SEGMEN_OPERASIONAL.map((s) => ({
      kunci: s,
      label: LABEL_SEGMEN[s],
      departemen_id: p.segmen[s],
      departemen_nama: p.segmen[s] ? (depPer.get(p.segmen[s]) ?? null) : null,
    })),
    rekening: rekening.map((r) => {
      const otomatis = cocokOtomatis(r, p.akunBank);
      return {
        id: r.id,
        bank: r.bank,
        nomor_akhir: r.nomor_akhir,
        akun_id: r.akun_id,
        akun_nama: namaAkun(akunPer.get(r.akun_id)),
        otomatis_id: otomatis,
        otomatis_nama: namaAkun(akunPer.get(otomatis)),
        terlihat_at: r.terlihat_at,
      };
    }),
  };
}

async function periksaAkun(k, id, label, tipeBoleh) {
  const { rows } = await k.query(`${INFO_AKUN} where a.id = $1`, [id]);
  const a = rows[0];
  if (!a) throw galat.permintaan(`Akun untuk ${label} tidak ditemukan.`);
  if (!tipeBoleh.includes(a.tipe)) {
    throw galat.permintaan(`Akun ${a.kode} ${a.nama} tidak bisa dipakai untuk ${label}: tipenya ${namaTipeAkun(a.tipe)}.`);
  }
  if (a.punya_anak) throw galat.permintaan(`Akun ${a.kode} ${a.nama} adalah akun induk; pilih salah satu sub akunnya.`);
  if (a.nonaktif) throw galat.permintaan(`Akun ${a.kode} ${a.nama} sedang nonaktif.`);
  return a;
}

/**
 * Menyimpan pemetaan. Body (semua bagian tidak wajib; yang tidak dikirim tetap):
 *   { akun: { kunci: akun_id }, segmen: { segmen: departemen_id | null }, rekening: { id: akun_id | null } }
 * akun_id rekening null = kembali ke cocok otomatis.
 */
export async function simpanPemetaan(body, req) {
  return dalamTransaksi(async (k) => {
    const sebelum = {};
    const sesudah = {};
    const { rows: lama } = await k.query(
      `select p.kunci, p.akun_id, a.kode || ' ' || a.nama as akun_nama, d.nama as departemen_nama, p.departemen_id
         from pemetaan_operasional p left join akun a on a.id = p.akun_id left join departemen d on d.id = p.departemen_id
        for update of p`,
    );
    const lamaPer = new Map(lama.map((r) => [r.kunci, r]));

    for (const [kunci, id] of Object.entries(body.akun ?? {})) {
      const a = await periksaAkun(k, id, LABEL_AKUN[kunci], TIPE_BOLEH[kunci]);
      const l = lamaPer.get(kunci);
      if (!l) throw galat.permintaan(`Pemetaan ${LABEL_AKUN[kunci]} belum tersedia: pembaruan database belum dipasang.`);
      if (l.akun_id === id) continue;
      await k.query("update pemetaan_operasional set akun_id = $2, diubah_oleh = $3, diubah_at = now() where kunci = $1", [kunci, id, req.pengguna.id]);
      sebelum[`Akun ${LABEL_AKUN[kunci]}`] = l?.akun_nama ?? "—";
      sesudah[`Akun ${LABEL_AKUN[kunci]}`] = `${a.kode} ${a.nama}`;
    }

    for (const [segmen, id] of Object.entries(body.segmen ?? {})) {
      let nama = "Tanpa lini bisnis";
      if (id) {
        const { rows } = await k.query("select nama from departemen where id = $1", [id]);
        if (!rows[0]) throw galat.permintaan("Lini bisnis tidak ditemukan.");
        nama = rows[0].nama;
      }
      const l = lamaPer.get(`segmen:${segmen}`);
      if ((l?.departemen_id ?? null) === id) continue;
      await k.query("update pemetaan_operasional set departemen_id = $2, diubah_oleh = $3, diubah_at = now() where kunci = $1", [
        `segmen:${segmen}`,
        id,
        req.pengguna.id,
      ]);
      sebelum[`Lini bisnis ${LABEL_SEGMEN[segmen]}`] = l?.departemen_nama ?? "Tanpa lini bisnis";
      sesudah[`Lini bisnis ${LABEL_SEGMEN[segmen]}`] = nama;
    }

    for (const [rekId, id] of Object.entries(body.rekening ?? {})) {
      const { rows } = await k.query(
        `select r.bank, r.nomor_akhir, r.akun_id, a.kode || ' ' || a.nama as akun_nama
           from rekening_operasional r left join akun a on a.id = r.akun_id where r.id = $1 for update of r`,
        [rekId],
      );
      const r = rows[0];
      if (!r) throw galat.permintaan("Rekening dari Operasional tidak dikenal.");
      const label = `Rekening ${r.bank} nomor akhir ${r.nomor_akhir}`;
      const a = id ? await periksaAkun(k, id, label, ["kas_bank"]) : null;
      if ((r.akun_id ?? null) === id) continue;
      await k.query("update rekening_operasional set akun_id = $2, diubah_oleh = $3, diubah_at = now() where id = $1", [rekId, id, req.pengguna.id]);
      sebelum[label] = r.akun_nama ?? "Otomatis";
      sesudah[label] = a ? `${a.kode} ${a.nama}` : "Otomatis";
    }

    if (Object.keys(sesudah).length) {
      await catatLog(k, req, { tindakan: "ubah", menu: "pemetaan_operasional", referensi: "Pemetaan Operasional", sebelum, sesudah });
    }
    return { diubah: Object.keys(sesudah).length };
  });
}
