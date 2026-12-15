// Penjualan › Jurnal Otomatis (spec §5.3): penjualan, retur, pembayaran, dan pengembalian dari aplikasi
// Operasional dibukukan otomatis ke Buku Besar mulai 1 Januari 2027. Bagian bersusun: status sinkron,
// pemberitahuan bulan terkunci, daftar jurnal (baca-saja), dan pratinjau November–Desember 2026.
import { FiInfo } from "react-icons/fi";
import { URL_OPERASIONAL } from "@/shared/lib/operasional";
import { useHak } from "@/entities/navigasi";
import { useStatusSinkron } from "@/entities/jurnal-otomatis";
import { TombolOperasional } from "./ui/bersama";
import { StatusSinkron } from "./ui/StatusSinkron";
import { PemberitahuanBulanTerkunci } from "./ui/PemberitahuanBulanTerkunci";
import { DaftarJurnalOtomatis } from "./ui/DaftarJurnalOtomatis";
import { Pratinjau } from "./ui/Pratinjau";

export function JurnalOtomatisPage() {
  const hak = useHak("jurnal_otomatis");
  const status = useStatusSinkron();
  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-muted/50 p-3 text-sm md:flex-row md:items-center md:justify-between">
        <div className="space-y-0.5">
          <p className="flex items-start gap-2 font-medium text-foreground">
            <FiInfo className="mt-0.5 h-4 w-4 shrink-0 text-[hsl(var(--primary))]" aria-hidden />
            Data ini hanya bisa diubah di aplikasi Operasional
          </p>
          <p className="pl-6 text-muted-foreground">Penjualan, retur, dan pembayaran dari aplikasi Operasional dibukukan otomatis.</p>
        </div>
        <TombolOperasional url={URL_OPERASIONAL} className="ml-6 self-start md:ml-0 md:self-auto" />
      </div>
      <StatusSinkron bolehUbah={hak.ubah} />
      <PemberitahuanBulanTerkunci bolehUbah={hak.ubah} />
      <DaftarJurnalOtomatis mulaiPeriode={status.data?.mulai_periode} />
      <Pratinjau />
    </div>
  );
}
