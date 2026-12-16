// Pratinjau November–Desember 2026 (spec §5.3 "Uji coba Desember"): hitungan jurnal otomatis dari data
// Operasional, ditampilkan per bulan dan per lini bisnis untuk dibandingkan dengan Accurate. Tidak disimpan.
import { useState } from "react";
import { FiChevronDown, FiEye, FiInfo, FiRefreshCw } from "react-icons/fi";
import { ErrorState, TableSkeleton } from "@/shared/ui/bits";
import { Button } from "@/shared/ui/button";
import { Label } from "@/shared/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/shared/ui/collapsible";
import { tanggal, tanggalJam } from "@/shared/lib/format";
import { cn } from "@/shared/lib/cn";
import { formatRupiah } from "@/shared/lib/uang";
import { NAMA_JENIS, usePratinjau } from "@/entities/jurnal-otomatis";
import { DaftarPeringatan, KotakMasalah, TombolOperasional, uangAtauStrip } from "./bersama";

const SEMUA = "semua";

function TabelBulan({ bulan, lini }) {
  const baris = bulan.akun
    .map((a) => ({ ...a, ...(lini === SEMUA ? { debit: a.debit, kredit: a.kredit } : (a.per_lini[lini] ?? { debit: "0", kredit: "0" })) }))
    .filter((a) => Number(a.debit) !== 0 || Number(a.kredit) !== 0);
  return (
    <div className="space-y-2">
      <h3 className="text-sm font-bold text-foreground">{bulan.nama}</h3>
      {!baris.length ? (
        <p className="rounded-lg border border-border p-3 text-sm text-muted-foreground">Tidak ada jurnal di bulan ini untuk lini bisnis yang dipilih.</p>
      ) : (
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
              {baris.map((a) => (
                <tr key={a.akun_id ?? a.akun} className="border-t border-border/70">
                  <td className="px-3 py-2">{a.akun}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">{uangAtauStrip(a.debit)}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">{uangAtauStrip(a.kredit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function DaftarJurnalPratinjau({ jurnal }) {
  const [buka, setBuka] = useState(false);
  return (
    <Collapsible open={buka} onOpenChange={setBuka}>
      <CollapsibleTrigger asChild>
        <Button variant="outline" size="sm" className="gap-2 hover:bg-muted hover:text-foreground">
          <FiChevronDown className={cn("h-4 w-4 transition-transform", buka && "rotate-180")} aria-hidden />
          {buka ? "Sembunyikan" : "Lihat"} {jurnal.length} jurnal
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="mt-3 space-y-2">
        {jurnal.map((j) => (
          <div key={`${j.jenis}-${j.nomor}-${j.tanggal}-${j.keterangan}`} className="space-y-2 rounded-lg border border-border p-3 text-sm">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <p className="font-medium text-foreground">{j.keterangan}</p>
                <p className="text-muted-foreground">
                  {NAMA_JENIS[j.jenis]}, {tanggal(j.tanggal)}
                </p>
              </div>
              <TombolOperasional url={j.url_operasional} className="shrink-0 self-start" />
            </div>
            <ul className="space-y-1">
              {j.baris.map((b, i) => (
                <li key={i} className="flex flex-wrap justify-between gap-x-3 border-t border-border/60 pt-1">
                  <span className="text-foreground">
                    {b.akun} <span className="text-muted-foreground">({b.lini})</span>
                  </span>
                  <span className="tabular-nums text-foreground">
                    {Number(b.debit) ? `Debit ${uangAtauStrip(b.debit)}` : `Kredit ${uangAtauStrip(b.kredit)}`}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </CollapsibleContent>
    </Collapsible>
  );
}

export function Pratinjau() {
  const [aktif, setAktif] = useState(false);
  const [lini, setLini] = useState(SEMUA);
  const q = usePratinjau(aktif);

  return (
    <section aria-label="Pratinjau November sampai Desember 2026" className="space-y-4 rounded-2xl border border-border bg-card p-4 shadow-card sm:p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-base font-bold text-foreground md:text-lg">Pratinjau 1 November–31 Desember 2026</h2>
          <p className="text-sm text-muted-foreground">
            Uji coba: hitungan jurnal otomatis dari data Operasional, untuk dibandingkan dengan penjualan di Accurate per bulan dan per lini bisnis.
            Pratinjau tidak disimpan ke Buku Besar.
          </p>
        </div>
        {!aktif ? (
          <Button onClick={() => setAktif(true)} className="gap-2 self-start">
            <FiEye className="h-4 w-4" aria-hidden /> Tampilkan pratinjau
          </Button>
        ) : (
          <Button variant="outline" onClick={() => q.refetch()} disabled={q.isFetching} className="gap-2 self-start hover:bg-muted hover:text-foreground">
            <FiRefreshCw className={cn("h-4 w-4", q.isFetching && "animate-spin")} aria-hidden /> Muat ulang
          </Button>
        )}
      </div>

      {aktif &&
        (q.isError ? (
          <ErrorState pesan={q.error?.message} aksi={<Button onClick={() => q.refetch()}>Coba lagi</Button>} />
        ) : !q.data ? (
          <div className="space-y-2">
            <p className="text-sm text-muted-foreground">Mengambil data dari aplikasi Operasional, bisa sampai 20 detik…</p>
            <TableSkeleton />
          </div>
        ) : (
          <div className="space-y-4">
            <p className="flex items-start gap-2 text-sm text-muted-foreground">
              <FiInfo className="mt-0.5 h-4 w-4 shrink-0 text-[hsl(var(--primary))]" aria-hidden />
              Data Operasional per {tanggalJam(q.data.diperbarui)}.
            </p>
            <KotakMasalah
              judul="Cek dari aplikasi Operasional tidak lolos, jadi angka di bawah belum bisa dianggap benar. Laporkan ke Lutfi:"
              butir={q.data.cek_gagal}
            />
            <KotakMasalah judul="Yang perlu dibereskan sebelum sinkron sungguhan bisa jalan:" butir={q.data.masalah} />
            <div className="max-w-xs space-y-1.5">
              <Label htmlFor="pratinjau-lini">Lini bisnis</Label>
              <Select value={lini} onValueChange={setLini}>
                <SelectTrigger id="pratinjau-lini">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={SEMUA}>Semua lini bisnis</SelectItem>
                  {q.data.lini.map((l) => (
                    <SelectItem key={l.kunci} value={l.kunci}>
                      {l.nama}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-4 lg:grid-cols-2">
              {q.data.bulan.map((b) => (
                <TabelBulan key={b.kunci} bulan={b} lini={lini} />
              ))}
            </div>
            <p className="text-sm text-foreground">
              Cocok per dokumen: {q.data.dokumen.cocok} dari {q.data.dokumen.diperiksa} dokumen.
            </p>
            {q.data.pembelian && (
              <p className="text-sm text-foreground">
                Pembelian: cocok {q.data.pembelian.invoice_dicek - q.data.pembelian.invoice_beda} dari {q.data.pembelian.invoice_dicek} invoice supplier dan{" "}
                {q.data.pembelian.penerimaan_dicek - q.data.pembelian.penerimaan_beda} dari {q.data.pembelian.penerimaan_dicek} penerimaan barang. Barang diterima
                belum ditagih menurut EATS {formatRupiah(q.data.pembelian.belum_ditagih_eats)}, menurut Operasional{" "}
                {formatRupiah(q.data.pembelian.belum_ditagih_operasional)}.
              </p>
            )}
            <DaftarPeringatan
              peringatan={q.data.peringatan}
              keterangan="Dokumen yang dibayar sesudah 31 Desember 2026 wajar terlihat beda di sini, karena pembayarannya di luar rentang pratinjau."
            />
            {q.data.jurnal.length > 0 && <DaftarJurnalPratinjau jurnal={q.data.jurnal} />}
          </div>
        ))}
    </section>
  );
}
