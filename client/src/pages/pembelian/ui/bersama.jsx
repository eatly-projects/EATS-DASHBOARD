// Potongan tampilan yang dipakai semua halaman Pembelian (baca-saja dari Operasional).
import { Fragment, useState } from "react";
import { FiAlertTriangle, FiExternalLink, FiInfo, FiRefreshCw } from "react-icons/fi";
import { ErrorState, TableSkeleton } from "@/shared/ui/bits";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { formatRupiah } from "@/shared/lib/uang";
import { tanggalJam } from "@/shared/lib/format";
import { URL_OPERASIONAL } from "@/shared/lib/operasional";
import { cn } from "@/shared/lib/cn";

export const nol = (teks) => !teks || Number(teks) === 0;

export function Uang({ teks, className }) {
  return <span className={cn("tabular-nums", nol(teks) && "text-muted-foreground", className)}>{formatRupiah(teks)}</span>;
}

export function KartuAngka({ label, teks, tegas, peringatan, catatan }) {
  return (
    <div className={cn("rounded-xl border border-border bg-card p-3", tegas && "border-[hsl(var(--primary))]/30 bg-[hsl(var(--accent))]/40")}>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={cn("mt-1 text-base font-bold tabular-nums sm:text-lg", nol(teks) ? "text-muted-foreground" : peringatan ? "text-destructive" : "text-foreground")}>
        {formatRupiah(teks)}
      </p>
      {catatan && <p className="mt-0.5 text-xs text-muted-foreground">{catatan}</p>}
    </div>
  );
}

export function TombolOperasional({ url }) {
  if (!url) return null;
  return (
    <Button asChild variant="outline" size="sm" className="gap-2 hover:bg-muted hover:text-foreground">
      <a href={url} target="_blank" rel="noopener noreferrer">
        <FiExternalLink className="h-4 w-4" aria-hidden /> Buka di Operasional
      </a>
    </Button>
  );
}

export function CatatanBacaSaja({ diperbarui, sedangMemuat, onMuatUlang }) {
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-muted/50 p-3 text-sm md:flex-row md:items-center md:justify-between">
      <div className="space-y-0.5">
        <p className="flex items-start gap-2 font-medium text-foreground">
          <FiInfo className="mt-0.5 h-4 w-4 shrink-0 text-[hsl(var(--primary))]" aria-hidden />
          Data pembelian hanya bisa diubah di aplikasi Operasional
        </p>
        <p className="pl-6 text-muted-foreground">Diperbarui terakhir {diperbarui ? tanggalJam(diperbarui) : "—"}</p>
      </div>
      <div className="flex flex-wrap gap-2 pl-6 md:pl-0">
        <Button variant="outline" size="sm" className="gap-2 hover:bg-muted hover:text-foreground" onClick={onMuatUlang} disabled={sedangMemuat}>
          <FiRefreshCw className={cn("h-4 w-4", sedangMemuat && "animate-spin")} aria-hidden /> Muat ulang
        </Button>
        <Button asChild variant="outline" size="sm" className="gap-2 hover:bg-muted hover:text-foreground">
          <a href={`${URL_OPERASIONAL}/tagihan-supplier`} target="_blank" rel="noopener noreferrer">
            <FiExternalLink className="h-4 w-4" aria-hidden /> Buka di Operasional
          </a>
        </Button>
      </div>
    </div>
  );
}

function CekGagal({ daftar }) {
  return (
    <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm">
      <p className="flex items-start gap-2 font-semibold text-destructive">
        <FiAlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        Angka dari Operasional tidak lolos pemeriksaan, jadi tidak ditampilkan. Laporkan ke Lutfi:
      </p>
      <ul className="mt-2 list-disc space-y-1 pl-10 text-destructive/90">
        {daftar.map((n) => (
          <li key={n}>{n}</li>
        ))}
      </ul>
    </div>
  );
}

/** Kerangka halaman: catatan baca-saja, saringan (opsional), lalu isi atau keadaan memuat/galat/cek gagal. */
export function KerangkaPembelian({ q, label, saringan, children }) {
  return (
    <div className="space-y-4">
      <CatatanBacaSaja diperbarui={q.data?.diperbarui} sedangMemuat={q.isFetching} onMuatUlang={() => q.refetch()} />
      {saringan && (
        <section className="rounded-2xl border border-border bg-card p-4 shadow-card sm:p-5" aria-label="Saringan">
          {saringan}
        </section>
      )}
      <section className="space-y-4 rounded-2xl border border-border bg-card p-4 shadow-card sm:p-5" aria-label={label}>
        {q.data?.basi && (
          <p role="status" className="flex items-start gap-2 rounded-xl border border-[hsl(var(--warning))]/40 bg-[hsl(var(--warning))]/10 p-3 text-sm text-foreground">
            <FiAlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[hsl(var(--warning))]" aria-hidden />
            Data terbaru dari aplikasi Operasional belum bisa diambil. Yang tampil data terakhir per {tanggalJam(q.data.diperbarui)}.
          </p>
        )}
        {q.isError ? (
          <ErrorState pesan={q.error?.message} aksi={<Button onClick={() => q.refetch()}>Coba lagi</Button>} />
        ) : !q.data ? (
          <TableSkeleton />
        ) : q.data.cek_gagal?.length ? (
          <CekGagal daftar={q.data.cek_gagal} />
        ) : (
          children(q.data)
        )}
      </section>
    </div>
  );
}

const hariIni = () => new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);

/** Rentang bawaan: awal bulan ini sampai hari ini (WIB). */
export function useRentang() {
  const [rentang, setRentang] = useState(() => {
    const h = hariIni();
    return { dari: `${h.slice(0, 7)}-01`, sampai: h };
  });
  return [rentang, setRentang];
}

export function PilihRentang({ id, nilai, onUbah }) {
  const [isian, setIsian] = useState(nilai);
  const sah = isian.dari && isian.sampai && isian.dari <= isian.sampai;
  return (
    <form
      className="flex flex-wrap items-end gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (sah) onUbah(isian);
      }}
    >
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-dari`}>Dari tanggal</Label>
        <Input id={`${id}-dari`} type="date" value={isian.dari} onChange={(e) => setIsian({ ...isian, dari: e.target.value })} className="w-44" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-sampai`}>Sampai tanggal</Label>
        <Input id={`${id}-sampai`} type="date" value={isian.sampai} onChange={(e) => setIsian({ ...isian, sampai: e.target.value })} className="w-44" />
      </div>
      <Button type="submit" disabled={!sah}>
        Tampilkan
      </Button>
      {!sah && <p className="text-sm text-destructive">Tanggal awal tidak boleh setelah tanggal akhir.</p>}
    </form>
  );
}

/**
 * Tabel sederhana: tabel di layar lebar, kartu di HP. `kolom` = [{ judul, isi(baris), kanan?, utama? }].
 * Baris dengan `batal` dicoret dan diberi tanda "Dihapus".
 */
export function DaftarBaris({ kolom, baris, kunci = (b) => b.id, minLebar = "min-w-[880px]", kosong }) {
  if (!baris.length) return <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">{kosong}</p>;
  const utama = kolom.find((k) => k.utama) ?? kolom[0];
  return (
    <>
      <div className="hidden overflow-x-auto rounded-xl border border-border lg:block">
        <table className={cn("w-full text-sm", minLebar)}>
          <thead className="bg-muted/60 text-left text-xs text-muted-foreground">
            <tr>
              {kolom.map((k) => (
                <th key={k.judul} className={cn("px-3 py-2.5 font-medium", k.kanan && "text-right")}>
                  {k.judul}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {baris.map((b) => (
              <tr key={kunci(b)} className={cn("border-t border-border align-top", b.batal && "text-muted-foreground line-through decoration-muted-foreground/60")}>
                {kolom.map((k) => (
                  <td key={k.judul} className={cn("px-3 py-2.5", k.kanan && "whitespace-nowrap text-right")}>
                    {k.isi(b)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="space-y-3 lg:hidden">
        {baris.map((b) => (
          <li key={kunci(b)} className={cn("space-y-2 rounded-xl border border-border bg-background p-3", b.batal && "opacity-60")}>
            <div className="font-semibold text-foreground">
              {utama.isi(b)}
              {b.batal && <span className="ml-2 text-xs font-medium text-destructive">Dihapus</span>}
            </div>
            <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
              {kolom
                .filter((k) => k !== utama)
                .map((k) => (
                  <Fragment key={k.judul}>
                    <dt className="text-muted-foreground">{k.judul}</dt>
                    <dd className="text-right">{k.isi(b)}</dd>
                  </Fragment>
                ))}
            </dl>
          </li>
        ))}
      </ul>
    </>
  );
}
