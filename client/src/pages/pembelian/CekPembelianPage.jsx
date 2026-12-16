// Pembelian › Cek Pembelian: apakah hutang supplier dan persediaan di Buku Besar EATS sama dengan aplikasi
// Operasional pada satu tanggal? Per invoice supplier, per barang diterima, dan saldo akunnya.
import { useState } from "react";
import { FiAlertTriangle, FiCheckCircle, FiInfo } from "react-icons/fi";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { formatRupiah } from "@/shared/lib/uang";
import { tanggal } from "@/shared/lib/format";
import { cn } from "@/shared/lib/cn";
import { useCekPembelian } from "@/entities/pembelian";
import { KerangkaPembelian, TombolOperasional } from "./ui/bersama";

export const JUDUL_SALDO = {
  utang_usaha: "Utang Usaha ke supplier",
  belum_ditagih: "Barang diterima belum ditagih",
  persediaan_bahan_baku: "Persediaan bahan baku",
  persediaan_packaging: "Persediaan packaging",
};

export function KartuSaldo({ judul, s, labelEats = "Menurut EATS" }) {
  return (
    <div className={cn("rounded-xl border p-4", s.cocok ? "border-border bg-card" : "border-destructive/30 bg-destructive/5")}>
      <p className="flex items-center gap-2 font-semibold text-foreground">
        {s.cocok ? <FiCheckCircle className="h-4 w-4 text-[hsl(var(--success))]" aria-hidden /> : <FiAlertTriangle className="h-4 w-4 text-destructive" aria-hidden />}
        {judul}
      </p>
      {s.akun && <p className="text-xs text-muted-foreground">Akun {s.akun}</p>}
      <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
        <dt className="text-muted-foreground">Menurut Operasional</dt>
        <dd className="text-right font-semibold tabular-nums">{formatRupiah(s.operasional)}</dd>
        <dt className="text-muted-foreground">{labelEats}</dt>
        <dd className="text-right tabular-nums">{formatRupiah(s.eats)}</dd>
        <dt className="text-muted-foreground">Selisih</dt>
        <dd className={cn("text-right tabular-nums", !s.cocok && "font-semibold text-destructive")}>{formatRupiah(s.selisih)}</dd>
      </dl>
    </div>
  );
}

export function DaftarCatatan({ butir }) {
  if (!butir?.length) return null;
  return (
    <ul className="space-y-2">
      {butir.map((b, i) => (
        <li
          key={`${b.jenis}-${b.nomor}-${i}`}
          className="flex flex-col gap-2 rounded-xl border border-[hsl(var(--warning))]/40 bg-[hsl(var(--warning))]/10 p-3 text-sm sm:flex-row sm:items-center sm:justify-between"
        >
          <span>{b.pesan}</span>
          <TombolOperasional url={b.url_operasional} />
        </li>
      ))}
    </ul>
  );
}

export function Keterangan({ pesan }) {
  return (
    <p className="flex items-start gap-2 rounded-xl border border-border bg-muted/50 p-4 text-sm text-foreground">
      <FiInfo className="mt-0.5 h-4 w-4 shrink-0 text-[hsl(var(--primary))]" aria-hidden /> {pesan}
    </p>
  );
}

function Isi({ data }) {
  if (data.keadaan !== "siap") return <Keterangan pesan={data.pesan} />;
  const r = data.ringkas;
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">Posisi per {tanggal(data.per)}.</p>
      <div className="grid gap-3 md:grid-cols-2">
        {Object.entries(data.saldo).map(([k, s]) => (
          <KartuSaldo key={k} judul={JUDUL_SALDO[k] ?? k} s={s} />
        ))}
      </div>
      <p className="text-sm text-foreground">
        Sejak buku dimulai: cocok {r.invoice_dicek - r.invoice_beda} dari {r.invoice_dicek} invoice supplier dan {r.penerimaan_dicek - r.penerimaan_beda} dari{" "}
        {r.penerimaan_dicek} penerimaan barang yang belum ditagih.
      </p>
      <p className="text-xs text-muted-foreground">
        Saldo akun memakai semua jurnal yang disetujui sampai tanggal ini, termasuk saldo awal. Persediaan menurut Operasional = stok opname terakhir; di EATS
        persediaan baru sama setelah HPP bulanan dijurnal.
      </p>
      <DaftarCatatan butir={data.beda} />
      <DaftarCatatan butir={data.peringatan} />
    </div>
  );
}

export function CekPembelianPage() {
  const [per, setPer] = useState(null);
  const [isian, setIsian] = useState("");
  const q = useCekPembelian(per);
  return (
    <KerangkaPembelian
      q={q}
      label="Cek pembelian"
      saringan={
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            setPer(isian || null);
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="cek-pembelian-per">Posisi per tanggal (kosong = hari ini)</Label>
            <Input id="cek-pembelian-per" type="date" value={isian} onChange={(e) => setIsian(e.target.value)} className="w-44" />
          </div>
          <Button type="submit">Periksa</Button>
        </form>
      }
    >
      {(data) => <Isi data={data} />}
    </KerangkaPembelian>
  );
}
