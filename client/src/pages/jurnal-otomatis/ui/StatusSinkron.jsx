// Status sinkron terakhir dan tombol "Sinkronkan sekarang".
import { Link } from "react-router-dom";
import { FiInfo, FiRefreshCw } from "react-icons/fi";
import { ErrorState, Skeleton } from "@/shared/ui/bits";
import { Button } from "@/shared/ui/button";
import { tanggalJam } from "@/shared/lib/format";
import { cn } from "@/shared/lib/cn";
import { useHak } from "@/entities/navigasi";
import { NAMA_HASIL, useSinkronkan, useStatusSinkron } from "@/entities/jurnal-otomatis";
import { DaftarPeringatan, KotakMasalah } from "./bersama";

const hariIniJakarta = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());
/** "2027-01-01" → "1 Januari 2027" (kalimat penjelasan memakai nama bulan lengkap). */
const tanggalPanjang = (t) => new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${t}T00:00:00Z`));
const namaBulan = (b) => new Intl.DateTimeFormat("id-ID", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${b}-01T00:00:00Z`));
const WARNA_HASIL = {
  berhasil: "bg-[hsl(var(--success))]/10 text-[hsl(var(--success))]",
  gagal: "bg-destructive/10 text-destructive",
  berjalan: "bg-muted text-foreground",
  belum_mulai: "bg-muted text-muted-foreground",
};

function Isian({ label, children }) {
  return (
    <div className="space-y-0.5">
      <p className="text-xs text-muted-foreground">{label}</p>
      <div className="text-sm font-medium text-foreground">{children}</div>
    </div>
  );
}

export function StatusSinkron({ bolehUbah }) {
  const q = useStatusSinkron();
  const sinkron = useSinkronkan();
  const bolehPemetaan = useHak("pemetaan_operasional").lihat;

  if (q.isError) return <ErrorState pesan={q.error?.message} aksi={<Button onClick={() => q.refetch()}>Coba lagi</Button>} />;
  if (!q.data) return <Skeleton className="h-40 w-full rounded-2xl" />;

  const { mulai_periode: mulai, terakhir } = q.data;
  const belumMulai = hariIniJakarta() < mulai;

  return (
    <section aria-label="Sinkron" className="space-y-4 rounded-2xl border border-border bg-card p-4 shadow-card sm:p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-base font-bold text-foreground md:text-lg">Sinkron dengan aplikasi Operasional</h2>
          <p className="text-sm text-muted-foreground">Berjalan otomatis setiap malam. Tekan tombol untuk menyinkronkan sekarang.</p>
        </div>
        {bolehUbah && (
          <Button onClick={() => sinkron.mutate()} disabled={sinkron.isPending} className="gap-2 self-start">
            <FiRefreshCw className={cn("h-4 w-4", sinkron.isPending && "animate-spin")} aria-hidden />
            {sinkron.isPending ? "Menyinkronkan…" : "Sinkronkan sekarang"}
          </Button>
        )}
      </div>

      {belumMulai && (
        <p className="flex items-start gap-2 rounded-xl border border-border bg-muted/50 p-3 text-sm text-foreground">
          <FiInfo className="mt-0.5 h-4 w-4 shrink-0 text-[hsl(var(--primary))]" aria-hidden />
          Buku EATS dimulai {tanggalPanjang(mulai)}. Sebelum tanggal itu sinkron belum membukukan apa pun; pakai pratinjau di bawah untuk uji coba.
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Isian label="Sinkron terakhir">{terakhir ? tanggalJam(terakhir.selesai_at ?? terakhir.mulai_at) : "Belum pernah"}</Isian>
        <Isian label="Dijalankan oleh">{terakhir?.oleh_nama ?? "—"}</Isian>
        <Isian label="Hasil">
          {terakhir ? (
            <span className={cn("inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold", WARNA_HASIL[terakhir.hasil])}>{NAMA_HASIL[terakhir.hasil]}</span>
          ) : (
            "—"
          )}
        </Isian>
        <Isian label="Bulan yang ditulis ulang">{terakhir?.bulan_ditulis?.length ? terakhir.bulan_ditulis.map(namaBulan).join(", ") : "—"}</Isian>
      </div>
      {terakhir?.pesan && !(belumMulai && terakhir.hasil === "belum_mulai") && <p className="text-sm text-muted-foreground">{terakhir.pesan}</p>}

      {terakhir?.hasil === "gagal" && (
        <KotakMasalah
          judul="Sinkron terakhir berhenti. Jurnal lama tidak diubah."
          butir={terakhir.masalah?.length ? terakhir.masalah : [terakhir.pesan]}
          aksi={
            bolehPemetaan && terakhir.masalah?.length ? (
              <Button asChild variant="outline" size="sm" className="hover:bg-muted hover:text-foreground">
                <Link to="/pengaturan/pemetaan-operasional">Buka Pemetaan Operasional</Link>
              </Button>
            ) : null
          }
        />
      )}
      {terakhir?.hasil === "berhasil" && <DaftarPeringatan peringatan={terakhir.peringatan} />}
    </section>
  );
}
