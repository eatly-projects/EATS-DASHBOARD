// Penjualan › Penerimaan Penjualan (baca-saja, permintaan Lutfi dan Finance 3 Desember 2026): semua invoice
// klien dari aplikasi Operasional (termasuk invoice tanpa CO), yang sudah dibayar, dan sisanya, dengan tab per brand. Invoice dan pembayaran tetap diinput di
// Operasional. Kalau Operasional tidak bisa dihubungi, yang tampil data terakhir beserta waktunya; kalau ada
// cek Operasional yang gagal, angkanya tidak ditampilkan.
import { useMemo, useState } from "react";
import { FiAlertTriangle, FiExternalLink, FiInfo, FiRefreshCw } from "react-icons/fi";
import { EmptyState, ErrorState, TableSkeleton } from "@/shared/ui/bits";
import { Button } from "@/shared/ui/button";
import { Label } from "@/shared/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { dariSen, formatRupiah, keSen } from "@/shared/lib/uang";
import { namaBulan, tanggalJam } from "@/shared/lib/format";
import { URL_OPERASIONAL } from "@/shared/lib/operasional";
import { cn } from "@/shared/lib/cn";
import { STATUS, usePenerimaanPenjualan } from "@/entities/penerimaan-penjualan";
import { DaftarInvoice } from "./ui/DaftarInvoice";

const SEMUA = "semua";
const TANPA_BRAND = "tanpa-brand";
const kunciBrand = (b) => b.brand ?? TANPA_BRAND;
const KOLOM = ["total", "dibayar", "outstanding"];

/** Total baris yang sedang tampil, dihitung dalam sen. Invoice kertas: "—" selama ada baris tanpa datanya. */
function hitungTotal(baris) {
  const jumlah = Object.fromEntries(KOLOM.map((k) => [k, BigInt(0)]));
  let kirim = BigInt(0);
  let kirimDiketahui = baris.length > 0;
  for (const b of baris) {
    for (const k of KOLOM) jumlah[k] += keSen(b[k]) ?? BigInt(0);
    if (b.belum_kirim === null) kirimDiketahui = false;
    else kirim += keSen(b.belum_kirim) ?? BigInt(0);
  }
  return {
    jumlah_invoice: baris.length,
    ...Object.fromEntries(KOLOM.map((k) => [k, dariSen(jumlah[k])])),
    belum_kirim: kirimDiketahui ? dariSen(kirim) : null,
  };
}

function KartuAngka({ label, teks, tegas, keterangan }) {
  const kosong = teks === null || Number(teks) === 0;
  return (
    <div className={cn("rounded-xl border border-border bg-card p-3", tegas && "border-[hsl(var(--primary))]/30 bg-[hsl(var(--accent))]/40")}>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={cn("mt-1 text-base font-bold tabular-nums sm:text-lg", kosong ? "text-muted-foreground" : "text-foreground")}>{formatRupiah(teks)}</p>
      {keterangan && <p className="mt-0.5 text-xs text-muted-foreground">{keterangan}</p>}
    </div>
  );
}

function CatatanBacaSaja({ diperbarui, sedangMemuat, onMuatUlang }) {
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-muted/50 p-3 text-sm md:flex-row md:items-center md:justify-between">
      <div className="space-y-0.5">
        <p className="flex items-start gap-2 font-medium text-foreground">
          <FiInfo className="mt-0.5 h-4 w-4 shrink-0 text-[hsl(var(--primary))]" aria-hidden />
          Invoice dan pembayaran diinput di aplikasi Operasional; di sini hanya ditampilkan
        </p>
        <p className="pl-6 text-muted-foreground">Diperbarui terakhir {diperbarui ? tanggalJam(diperbarui) : "—"}</p>
      </div>
      <div className="flex flex-wrap gap-2 pl-6 md:pl-0">
        <Button variant="outline" size="sm" className="gap-2 hover:bg-muted hover:text-foreground" onClick={onMuatUlang} disabled={sedangMemuat}>
          <FiRefreshCw className={cn("h-4 w-4", sedangMemuat && "animate-spin")} aria-hidden /> Muat ulang
        </Button>
        <Button asChild variant="outline" size="sm" className="gap-2 hover:bg-muted hover:text-foreground">
          <a href={URL_OPERASIONAL} target="_blank" rel="noopener noreferrer">
            <FiExternalLink className="h-4 w-4" aria-hidden /> Buka di Operasional
          </a>
        </Button>
      </div>
    </div>
  );
}

function Pilihan({ id, label, value, onChange, pilihan }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {pilihan.map((p) => (
            <SelectItem key={p.kode} value={p.kode}>
              {p.nama}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/** Tab per brand (permintaan Lutfi: invoice Boomboo dan Hangry dipisah). Hanya tampil kalau ada lebih dari satu brand. */
function TabBrand({ pilihan, aktif, onPilih }) {
  return (
    <div role="tablist" aria-label="Brand" className="flex gap-1 overflow-x-auto rounded-xl bg-muted p-1 [scrollbar-width:none]">
      {pilihan.map((p) => {
        const dipilih = p.kode === aktif;
        return (
          <button
            key={p.kode}
            type="button"
            role="tab"
            aria-selected={dipilih}
            onClick={() => onPilih(p.kode)}
            className={cn(
              "shrink-0 rounded-lg px-4 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--ring))]",
              dipilih ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {p.nama}
            <span className="ml-1.5 text-xs text-muted-foreground">{p.jumlah}</span>
          </button>
        );
      })}
    </div>
  );
}

function GagalCek({ daftar }) {
  return (
    <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm">
      <p className="flex items-start gap-2 font-semibold text-destructive">
        <FiAlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        Angka invoice dari Operasional tidak lolos pemeriksaan, jadi tidak ditampilkan. Laporkan ke Lutfi:
      </p>
      <ul className="mt-2 list-disc space-y-1 pl-10 text-destructive/90">
        {daftar.map((n) => (
          <li key={n}>{n}</li>
        ))}
      </ul>
    </div>
  );
}

export function PenerimaanPenjualanPage() {
  const q = usePenerimaanPenjualan();
  const [brand, setBrand] = useState(null);
  const [pelanggan, setPelanggan] = useState(SEMUA);
  const [status, setStatus] = useState(SEMUA);
  const [bulan, setBulan] = useState(SEMUA);

  const semuaBaris = useMemo(() => q.data?.baris ?? [], [q.data]);
  const pilihanBrand = useMemo(() => {
    const jumlah = new Map();
    for (const b of semuaBaris) jumlah.set(kunciBrand(b), (jumlah.get(kunciBrand(b)) ?? 0) + 1);
    const nama = [...jumlah.keys()].filter((k) => k !== TANPA_BRAND).sort((a, b) => a.localeCompare(b, "id"));
    if (jumlah.has(TANPA_BRAND)) nama.push(TANPA_BRAND);
    if (nama.length < 2) return [];
    return [
      ...nama.map((k) => ({ kode: k, nama: k === TANPA_BRAND ? "Tanpa brand" : k, jumlah: jumlah.get(k) })),
      { kode: SEMUA, nama: "Semua brand", jumlah: semuaBaris.length },
    ];
  }, [semuaBaris]);
  // Tab pertama terpilih sampai pengguna memilih tab lain; kalau tab pilihan hilang dari data, kembali ke yang pertama.
  const brandAktif = pilihanBrand.some((p) => p.kode === brand) ? brand : (pilihanBrand[0]?.kode ?? SEMUA);
  const barisBrand = useMemo(
    () => (brandAktif === SEMUA ? semuaBaris : semuaBaris.filter((b) => kunciBrand(b) === brandAktif)),
    [semuaBaris, brandAktif],
  );

  const pilihanPelanggan = useMemo(() => {
    const nama = [...new Set(barisBrand.map((b) => b.pelanggan.nama))].sort((a, b) => a.localeCompare(b, "id"));
    return [{ kode: SEMUA, nama: "Semua pelanggan" }, ...nama.map((n) => ({ kode: n, nama: n }))];
  }, [barisBrand]);
  const pilihanBulan = useMemo(() => {
    const daftar = [...new Set(barisBrand.map((b) => b.tanggal_invoice.slice(0, 7)))].sort().reverse();
    return [{ kode: SEMUA, nama: "Semua bulan" }, ...daftar.map((p) => ({ kode: p, nama: namaBulan(p, { panjang: true }) }))];
  }, [barisBrand]);
  const dataLama = semuaBaris.some((b) => b.pembayaran === null);

  const cocokStatus = STATUS.find((s) => s.kode === status)?.cocok ?? (() => true);
  const baris = barisBrand.filter(
    (b) =>
      (pelanggan === SEMUA || b.pelanggan.nama === pelanggan) &&
      cocokStatus(b.status) &&
      (bulan === SEMUA || b.tanggal_invoice.startsWith(bulan)),
  );
  const total = hitungTotal(baris);
  const tersaring = pelanggan !== SEMUA || status !== SEMUA || bulan !== SEMUA;

  return (
    <div className="space-y-4">
      <CatatanBacaSaja diperbarui={q.data?.diperbarui} sedangMemuat={q.isFetching} onMuatUlang={() => q.refetch()} />
      <section className="space-y-4 rounded-2xl border border-border bg-card p-4 shadow-card sm:p-5" aria-label="Saringan">
        {pilihanBrand.length > 0 && <TabBrand pilihan={pilihanBrand} aktif={brandAktif} onPilih={setBrand} />}
        <div className="grid gap-3 lg:grid-cols-3">
          <Pilihan id="penerimaan-pelanggan" label="Pelanggan" value={pelanggan} onChange={setPelanggan} pilihan={pilihanPelanggan} />
          <Pilihan id="penerimaan-status" label="Status pembayaran" value={status} onChange={setStatus} pilihan={STATUS} />
          <Pilihan id="penerimaan-bulan" label="Bulan invoice" value={bulan} onChange={setBulan} pilihan={pilihanBulan} />
        </div>
      </section>
      <section className="space-y-4 rounded-2xl border border-border bg-card p-4 shadow-card sm:p-5" aria-label="Daftar invoice">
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
        ) : q.data.cek_gagal.length ? (
          <GagalCek daftar={q.data.cek_gagal} />
        ) : !semuaBaris.length ? (
          <EmptyState judul="Belum ada invoice" keterangan="Invoice yang dibuat di aplikasi Operasional akan tampil di sini." />
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
              <KartuAngka label="Total invoice" teks={total.total} keterangan={`${total.jumlah_invoice} invoice`} />
              <KartuAngka label="Sudah dibayar" teks={total.dibayar} />
              <KartuAngka label="Outstanding (belum dibayar)" teks={total.outstanding} tegas />
              <KartuAngka
                label="Invoice kertas belum dikirim"
                teks={total.belum_kirim}
                keterangan={total.belum_kirim === null ? "Menunggu data dari aplikasi Operasional" : null}
              />
            </div>
            <p className="text-sm text-muted-foreground">
              {dataLama &&
                "Rekening dan tanggal bayar, jatuh tempo invoice CO, dan status invoice kertas tampil setelah aplikasi Operasional mengirim datanya. "}
              Outstanding sudah dikurangi retur.
              {semuaBaris.some((b) => b.jenis_dokumen === "invoice_tanpa_co") && " Invoice tanpa CO ikut ditampilkan."}
            </p>
            {baris.length ? (
              <DaftarInvoice baris={baris} total={total} />
            ) : (
              <EmptyState
                judul="Tidak ada invoice yang cocok"
                keterangan={tersaring ? "Ubah pilihan pelanggan, status, atau bulan di atas." : undefined}
              />
            )}
          </>
        )}
      </section>
    </div>
  );
}
