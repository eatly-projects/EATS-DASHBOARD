// Potongan kecil yang dipakai beberapa bagian halaman Jurnal Otomatis.
import { FiAlertTriangle, FiExternalLink } from "react-icons/fi";
import { Button } from "@/shared/ui/button";
import { formatRupiah } from "@/shared/lib/uang";
import { cn } from "@/shared/lib/cn";

/** Nilai debit/kredit: nol ditampilkan "—", seperti laporan Buku Besar. */
export const uangAtauStrip = (teks) => (!teks || Number(teks) === 0 ? "—" : formatRupiah(teks));

/** Tautan ke dokumen di aplikasi Operasional; hanya alamat https. */
export function TombolOperasional({ url, label = "Buka di Operasional", className }) {
  if (!url || !url.startsWith("https://")) return null;
  return (
    <Button asChild variant="outline" size="sm" className={cn("gap-2 hover:bg-muted hover:text-foreground", className)}>
      <a href={url} target="_blank" rel="noopener noreferrer">
        <FiExternalLink className="h-4 w-4" aria-hidden /> {label}
      </a>
    </Button>
  );
}

/** Kotak merah berisi daftar masalah yang menghentikan sinkron (atau cek yang gagal). */
export function KotakMasalah({ judul, butir, aksi }) {
  if (!butir?.length) return null;
  return (
    <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm">
      <p className="flex items-start gap-2 font-semibold text-destructive">
        <FiAlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        {judul}
      </p>
      <ul className="mt-2 list-disc space-y-1 pl-10 text-destructive/90">
        {butir.map((b) => (
          <li key={b}>{b}</li>
        ))}
      </ul>
      {aksi && <div className="mt-3 pl-6">{aksi}</div>}
    </div>
  );
}

// Peringatan pembelian membawa kalimatnya sendiri (`pesan`).
const teksPeringatan = (p) =>
  p.pesan
    ? p.pesan
    : p.jenis === "cek_dokumen"
    ? `${p.nomor}: sisa piutang menurut EATS ${formatRupiah(p.menurut_eats)}, menurut Operasional ${formatRupiah(p.menurut_operasional)}.`
    : `${p.nomor} (${p.customer}) sudah dibatalkan, tetapi masih ada uang klien ${formatRupiah(p.jumlah)}. Kembalikan atau pindahkan uangnya di aplikasi Operasional.`;

/** Peringatan kuning: tidak menghentikan sinkron, tetapi perlu dibereskan di Operasional. */
export function DaftarPeringatan({ peringatan, keterangan }) {
  if (!peringatan?.length) return null;
  return (
    <div role="status" className="rounded-xl border border-[hsl(var(--warning))]/40 bg-[hsl(var(--warning))]/10 p-4 text-sm">
      <p className="flex items-start gap-2 font-semibold text-foreground">
        <FiAlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[hsl(var(--warning))]" aria-hidden />
        {peringatan.length} hal perlu diperiksa
      </p>
      {keterangan && <p className="mt-1 pl-6 text-muted-foreground">{keterangan}</p>}
      <ul className="mt-3 space-y-2 pl-6">
        {peringatan.map((p, i) => (
          <li key={`${p.jenis}-${p.nomor}-${i}`} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <span className="text-foreground">{teksPeringatan(p)}</span>
            <TombolOperasional url={p.url_operasional} className="shrink-0 self-start" />
          </li>
        ))}
      </ul>
    </div>
  );
}
