// Penjualan › Jurnal Otomatis: sinkron dari aplikasi Operasional, daftar jurnalnya, pemberitahuan bulan
// terkunci, dan pratinjau November–Desember 2026. Jurnal otomatis tidak bisa diubah atau dihapus di sini.
import crypto from "node:crypto";
import { Router } from "express";
import { AppError, galat, kirim } from "../../shared/http.js";
import { wajibMasuk } from "../../shared/middleware/auth.js";
import { wajibHak } from "../../shared/akses/hak.js";
import {
  ambilJurnalOtomatis,
  daftarJurnalOtomatis,
  daftarPemberitahuan,
  sinkronkan,
  statusSinkron,
  tandaiDibaca,
} from "./sinkron.service.js";
import { pratinjau } from "./pratinjau.service.js";

export const jurnalOtomatisRouter = Router();

// Sinkron setiap malam oleh Vercel Cron (vercel.json). Vercel mengirim "Authorization: Bearer <CRON_SECRET>".
// Tanpa login, jadi didaftarkan sebelum wajibMasuk.
jurnalOtomatisRouter.get("/malam", async (req, res) => {
  const rahasia = (process.env.CRON_SECRET || "").trim();
  if (!rahasia) throw new AppError(503, "CRON_BELUM_DIPASANG", "Kunci sinkron malam (CRON_SECRET) belum dipasang. Laporkan ke Lutfi.");
  const kiriman = Buffer.from(req.get("authorization") ?? "");
  const harap = Buffer.from(`Bearer ${rahasia}`);
  if (kiriman.length !== harap.length || !crypto.timingSafeEqual(kiriman, harap)) throw galat.dilarang("Kunci sinkron malam salah.");
  kirim(res, await sinkronkan({ cara: "malam" }));
});

jurnalOtomatisRouter.use(wajibMasuk);

jurnalOtomatisRouter.get("/status", wajibHak("jurnal_otomatis", "lihat"), async (_req, res) => kirim(res, await statusSinkron()));

jurnalOtomatisRouter.post("/sinkron", wajibHak("jurnal_otomatis", "ubah"), async (req, res) =>
  kirim(res, await sinkronkan({ cara: "tombol", pelaku: req })),
);

jurnalOtomatisRouter.get("/jurnal", wajibHak("jurnal_otomatis", "lihat"), async (req, res) => {
  const halaman = Number.parseInt(req.query.halaman ?? "1", 10);
  kirim(res, await daftarJurnalOtomatis({ bulan: req.query.bulan || null, halaman: Number.isInteger(halaman) && halaman > 0 ? halaman : 1 }));
});

jurnalOtomatisRouter.get("/jurnal/:id", wajibHak("jurnal_otomatis", "lihat"), async (req, res) => kirim(res, await ambilJurnalOtomatis(req.params.id)));

jurnalOtomatisRouter.get("/pemberitahuan", wajibHak("jurnal_otomatis", "lihat"), async (_req, res) => kirim(res, await daftarPemberitahuan()));

jurnalOtomatisRouter.post("/pemberitahuan/:id/dibaca", wajibHak("jurnal_otomatis", "ubah"), async (req, res) =>
  kirim(res, await tandaiDibaca(req.params.id, req.pengguna)),
);

// Uji coba Desember: memanggil Operasional (bisa sampai 20 detik) dan tidak menyimpan jurnal.
jurnalOtomatisRouter.get("/pratinjau", wajibHak("jurnal_otomatis", "lihat"), async (_req, res) => kirim(res, await pratinjau()));
