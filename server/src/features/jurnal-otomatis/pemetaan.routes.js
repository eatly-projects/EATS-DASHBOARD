// Pengaturan › Pemetaan Operasional (khusus Administrator, seperti menu Pengaturan lain).
import { Router } from "express";
import { z } from "zod";
import { bacaBody, kirim } from "../../shared/http.js";
import { hanyaAdmin, wajibMasuk } from "../../shared/middleware/auth.js";
import { SEGMEN_OPERASIONAL } from "./kejadian.baca.js";
import { pemetaanUntukLayar, simpanPemetaan } from "./pemetaan.service.js";
import { KUNCI_AKUN } from "./susun.js";

export const pemetaanOperasionalRouter = Router();
pemetaanOperasionalRouter.use(wajibMasuk, hanyaAdmin);

const idAkun = z.uuid({ error: "Akun tidak dikenal." });
const skema = z.object({
  akun: z.partialRecord(z.enum(KUNCI_AKUN, { error: "Jenis akun pemetaan tidak dikenal." }), idAkun).optional(),
  segmen: z
    .partialRecord(z.enum(SEGMEN_OPERASIONAL, { error: "Lini bisnis Operasional tidak dikenal." }), z.uuid({ error: "Lini bisnis tidak dikenal." }).nullable())
    .optional(),
  rekening: z.record(z.uuid({ error: "Rekening dari Operasional tidak dikenal." }), idAkun.nullable()).optional(),
});

pemetaanOperasionalRouter.get("/", async (_req, res) => kirim(res, await pemetaanUntukLayar()));

pemetaanOperasionalRouter.put("/", async (req, res) => {
  const body = bacaBody(skema, req.body);
  await simpanPemetaan(body, req);
  kirim(res, await pemetaanUntukLayar());
});
