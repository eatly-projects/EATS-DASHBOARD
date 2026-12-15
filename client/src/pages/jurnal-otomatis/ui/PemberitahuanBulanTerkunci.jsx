// Pemberitahuan bulan terkunci yang jurnal otomatisnya ditulis ulang (spec §5.3): tampil sampai ditandai
// sudah dibaca. Isinya selisih per dokumen.
import { FiBell, FiCheck } from "react-icons/fi";
import { Button } from "@/shared/ui/button";
import { tanggalJam } from "@/shared/lib/format";
import { usePemberitahuanOperasional, useTandaiDibaca } from "@/entities/jurnal-otomatis";
import { TombolOperasional } from "./bersama";

export function PemberitahuanBulanTerkunci({ bolehUbah }) {
  const q = usePemberitahuanOperasional(true);
  const tandai = useTandaiDibaca();
  const daftar = q.data?.belum_dibaca ?? [];
  if (!daftar.length) return null;

  return (
    <section aria-label="Pemberitahuan" className="space-y-3">
      {daftar.map((p) => (
        <div key={p.id} className="space-y-3 rounded-2xl border border-[hsl(var(--warning))]/50 bg-[hsl(var(--warning))]/10 p-4 sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <p className="flex items-start gap-2 text-sm font-semibold text-foreground">
              <FiBell className="mt-0.5 h-4 w-4 shrink-0 text-[hsl(var(--warning))]" aria-hidden />
              Jurnal otomatis {p.bulan_nama} ditulis ulang pada {tanggalJam(p.dibuat_at)} karena data di aplikasi Operasional atau Pemetaan
              Operasional berubah, padahal bulan itu sudah dikunci.
            </p>
            {bolehUbah && (
              <Button variant="outline" size="sm" className="gap-2 self-start hover:bg-muted hover:text-foreground" disabled={tandai.isPending} onClick={() => tandai.mutate(p.id)}>
                <FiCheck className="h-4 w-4" aria-hidden /> Tandai sudah dibaca
              </Button>
            )}
          </div>
          <div className="overflow-x-auto rounded-lg border border-border bg-card">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-muted text-left text-muted-foreground">
                  <th scope="col" className="px-3 py-2 font-semibold">Dokumen</th>
                  <th scope="col" className="px-3 py-2 text-right font-semibold">Sebelum</th>
                  <th scope="col" className="px-3 py-2 text-right font-semibold">Sesudah</th>
                  <th scope="col" className="px-3 py-2"><span className="sr-only">Tautan</span></th>
                </tr>
              </thead>
              <tbody>
                {p.ringkasan.map((r) => (
                  <tr key={r.label} className="border-t border-border/70">
                    <td className="px-3 py-2 align-top">{r.label}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-right align-top tabular-nums">{r.sebelum}</td>
                    <td className="px-3 py-2 text-right align-top tabular-nums">{r.sesudah}</td>
                    <td className="px-3 py-2 text-right align-top">
                      <TombolOperasional url={r.url_operasional} label="Buka" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </section>
  );
}
