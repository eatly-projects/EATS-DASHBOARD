// Daftar jurnal otomatis per bulan, dan rinciannya di laci samping. Baca-saja: jurnal ini hanya bisa
// berubah lewat aplikasi Operasional (spec §5.3).
import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { FiInfo } from "react-icons/fi";
import { ErrorState, TableSkeleton } from "@/shared/ui/bits";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/shared/ui/sheet";
import { formatRupiah } from "@/shared/lib/uang";
import { tanggal } from "@/shared/lib/format";
import { useBuangParameter } from "@/shared/lib/useBuangParameter";
import { DaftarData } from "@/widgets/daftar-form/ui/DaftarData";
import { ChipFilter } from "@/widgets/daftar-form/ui/ChipFilter";
import { NAMA_JENIS, useDaftarJurnalOtomatis, useJurnalOtomatis } from "@/entities/jurnal-otomatis";
import { TombolOperasional, uangAtauStrip } from "./bersama";

const SEMUA = "semua";
const namaBulan = (b) => new Intl.DateTimeFormat("id-ID", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${b}-01T00:00:00Z`));

/** Pilihan bulan dari awal buku sampai bulan ini (paling sedikit bulan pertama buku), terbaru di atas. */
function pilihanBulan(mulai) {
  const hariIni = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date()).slice(0, 7);
  const akhir = hariIni > mulai.slice(0, 7) ? hariIni : mulai.slice(0, 7);
  const hasil = [];
  let [t, b] = mulai.slice(0, 7).split("-").map(Number);
  for (;;) {
    const k = `${t}-${String(b).padStart(2, "0")}`;
    if (k > akhir) break;
    hasil.unshift({ nilai: k, label: namaBulan(k) });
    b += 1;
    if (b > 12) [t, b] = [t + 1, 1];
  }
  return [{ nilai: SEMUA, label: "Semua bulan" }, ...hasil];
}

function RincianJurnal({ id }) {
  const q = useJurnalOtomatis(id);
  if (q.isError) return <ErrorState pesan={q.error?.message} />;
  if (!q.data) return <TableSkeleton baris={4} />;
  const j = q.data;
  return (
    <div className="space-y-4">
      <div className="space-y-1 text-sm">
        <p className="text-muted-foreground">
          {NAMA_JENIS[j.jenis]} · {tanggal(j.tanggal)}
        </p>
        <p className="font-medium text-foreground">{j.keterangan}</p>
      </div>
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-muted/50 p-3 text-sm">
        <p className="flex items-start gap-2 font-medium text-foreground">
          <FiInfo className="mt-0.5 h-4 w-4 shrink-0 text-[hsl(var(--primary))]" aria-hidden />
          Data ini hanya bisa diubah di aplikasi Operasional
        </p>
        <TombolOperasional url={j.url_operasional} className="self-start" />
      </div>
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-muted text-left text-muted-foreground">
              <th scope="col" className="px-3 py-2 font-semibold">Akun</th>
              <th scope="col" className="px-3 py-2 text-right font-semibold">Debit</th>
              <th scope="col" className="px-3 py-2 text-right font-semibold">Kredit</th>
            </tr>
          </thead>
          <tbody>
            {j.baris.map((b) => (
              <tr key={b.urutan} className="border-t border-border/70 align-top">
                <td className="px-3 py-2">
                  <p className="font-medium text-foreground">
                    {b.akun_kode} {b.akun_nama}
                  </p>
                  <p className="text-xs text-muted-foreground">{b.departemen_nama ?? "Tanpa lini bisnis"}{b.catatan ? `. ${b.catatan}` : ""}</p>
                </td>
                <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">{uangAtauStrip(b.debit)}</td>
                <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">{uangAtauStrip(b.kredit)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function DaftarJurnalOtomatis({ mulaiPeriode }) {
  const [bulan, setBulan] = useState(SEMUA);
  const [dipilih, setDipilih] = useState(null);
  const q = useDaftarJurnalOtomatis(bulan === SEMUA ? null : bulan);
  const baris = q.data?.pages.flatMap((p) => p.baris) ?? [];

  // Tautan dokumen asal dari Histori Bank atau Buku Besar: ?buka=<id jurnal>.
  const [cari] = useSearchParams();
  const idAlamat = cari.get("buka");
  const [alamatTerakhir, setAlamatTerakhir] = useState(null);
  if (idAlamat !== alamatTerakhir) {
    setAlamatTerakhir(idAlamat);
    if (idAlamat) setDipilih({ id: idAlamat, nomor: cari.get("judul") || "Jurnal otomatis" });
  }
  useBuangParameter(Boolean(idAlamat), ["buka", "judul"]);

  const kolom = [
    { kunci: "nomor", judul: "Nomor", render: (j) => <span className="font-medium text-foreground">{j.nomor}</span> },
    { kunci: "tanggal", judul: "Tanggal", render: (j) => <span className="whitespace-nowrap">{tanggal(j.tanggal)}</span> },
    { kunci: "jenis", judul: "Jenis", render: (j) => NAMA_JENIS[j.jenis] ?? "—" },
    { kunci: "keterangan", judul: "Keterangan", render: (j) => j.keterangan || "—" },
    { kunci: "total", judul: "Total", rata: "kanan", render: (j) => <span className="whitespace-nowrap">{formatRupiah(j.total)}</span> },
  ];

  return (
    <section aria-label="Daftar jurnal otomatis" className="space-y-2">
      <h2 className="text-base font-bold text-foreground md:text-lg">Jurnal otomatis yang sudah dibukukan</h2>
      <DaftarData
        kolom={kolom}
        baris={baris}
        memuat={q.isPending}
        galat={q.isError ? q.error : null}
        onMuatUlang={() => q.refetch()}
        onPilih={(j) => setDipilih({ id: j.id, nomor: j.nomor })}
        jumlah={q.data?.pages[0]?.jumlah}
        adaLagi={q.hasNextPage}
        onMuatLagi={() => q.fetchNextPage()}
        memuatLagi={q.isFetchingNextPage}
        satuan="jurnal"
        filter={mulaiPeriode && <ChipFilter label="Bulan" nilai={bulan} pilihan={pilihanBulan(mulaiPeriode)} onUbah={setBulan} />}
        kosong={{
          judul: "Belum ada jurnal otomatis",
          keterangan: "Jurnal muncul di sini setelah sinkron membukukan penjualan, retur, atau pembayaran dari aplikasi Operasional.",
        }}
        kartuHp={(j) => (
          <div className="space-y-1">
            <div className="flex items-start justify-between gap-3">
              <span className="font-medium text-foreground">{j.nomor}</span>
              <span className="whitespace-nowrap font-semibold tabular-nums">{formatRupiah(j.total)}</span>
            </div>
            <p className="text-sm text-muted-foreground">
              {NAMA_JENIS[j.jenis]}, {tanggal(j.tanggal)}
            </p>
            <p className="text-sm text-muted-foreground">{j.keterangan}</p>
          </div>
        )}
      />
      <Sheet open={Boolean(dipilih)} onOpenChange={(o) => !o && setDipilih(null)}>
        <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-lg">
          <SheetTitle>{dipilih?.nomor}</SheetTitle>
          <SheetDescription className="sr-only">Rincian jurnal otomatis</SheetDescription>
          <div className="mt-4">{dipilih && <RincianJurnal id={dipilih.id} />}</div>
        </SheetContent>
      </Sheet>
    </section>
  );
}
