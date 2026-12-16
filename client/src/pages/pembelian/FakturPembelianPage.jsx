// Pembelian › Faktur Pembelian (baca-saja): semua invoice supplier yang masih tercatat di Tagihan Supplier
// Operasional, dengan angka yang sama persis (sumbernya /hutang Operasional).
import { useState } from "react";
import { FiAlertTriangle, FiCheckCircle } from "react-icons/fi";
import { EmptyState } from "@/shared/ui/bits";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { tanggal } from "@/shared/lib/format";
import { NAMA_STATUS_HUTANG, useFakturPembelian } from "@/entities/pembelian";
import { DaftarBaris, KartuAngka, KerangkaPembelian, TombolOperasional, Uang, nol } from "./ui/bersama";

export function TandaCocok({ cocok }) {
  if (cocok === null || cocok === undefined) return null;
  return cocok ? (
    <p className="flex items-center gap-2 text-sm text-[hsl(var(--success))]">
      <FiCheckCircle className="h-4 w-4" aria-hidden /> Jumlah per supplier sama dengan halaman Tagihan Supplier di Operasional.
    </p>
  ) : (
    <p role="alert" className="flex items-center gap-2 text-sm font-medium text-destructive">
      <FiAlertTriangle className="h-4 w-4" aria-hidden /> Jumlah per supplier berbeda dengan ringkasan Operasional. Laporkan ke Lutfi.
    </p>
  );
}

const KOLOM = [
  {
    judul: "Invoice",
    utama: true,
    isi: (f) => (
      <span className="flex flex-col">
        <span className="font-medium text-foreground">{f.nomor}</span>
        <span className="text-xs text-muted-foreground">
          {f.supplier}
          {f.po && ` · ${f.po}`}
          {f.jumlah_penerimaan > 1 && ` · ${f.jumlah_penerimaan} kali terima barang`}
        </span>
      </span>
    ),
  },
  { judul: "Tgl invoice", isi: (f) => tanggal(f.tanggal_invoice) },
  { judul: "Barang diterima", isi: (f) => tanggal(f.tanggal_terima) },
  { judul: "Jatuh tempo", isi: (f) => (f.jatuh_tempo ? tanggal(f.jatuh_tempo) : "—") },
  { judul: "Tagihan", kanan: true, isi: (f) => <Uang teks={f.total} /> },
  { judul: "Retur", kanan: true, isi: (f) => <Uang teks={f.retur} /> },
  { judul: "Dibayar", kanan: true, isi: (f) => <Uang teks={f.dibayar} /> },
  {
    judul: "Sisa",
    kanan: true,
    isi: (f) => (
      <span className="flex flex-col items-end">
        <Uang teks={f.sisa} className="font-semibold" />
        {!nol(f.harus_dikembalikan) && <span className="text-xs text-[hsl(var(--warning))]">Supplier harus kembalikan <Uang teks={f.harus_dikembalikan} /></span>}
      </span>
    ),
  },
  { judul: "Status", isi: (f) => (f.dibayar_tunai ? "Dibayar tunai" : (NAMA_STATUS_HUTANG[f.status] ?? f.status)) },
  { judul: "Tindakan", isi: (f) => <TombolOperasional url={f.url_operasional} /> },
];

export function FakturPembelianPage() {
  const q = useFakturPembelian();
  const [cari, setCari] = useState("");
  const [hanyaBelumLunas, setHanyaBelumLunas] = useState(false);
  return (
    <KerangkaPembelian
      q={q}
      label="Faktur pembelian"
      saringan={
        <div className="flex flex-wrap items-end gap-4">
          <div className="w-full max-w-xs space-y-1.5">
            <Label htmlFor="faktur-cari">Cari nomor invoice atau supplier</Label>
            <Input id="faktur-cari" value={cari} onChange={(e) => setCari(e.target.value)} placeholder="Ketik untuk mencari" />
          </div>
          <label className="flex items-center gap-2 pb-2 text-sm">
            <input type="checkbox" checked={hanyaBelumLunas} onChange={(e) => setHanyaBelumLunas(e.target.checked)} className="h-4 w-4" />
            Hanya yang belum lunas
          </label>
        </div>
      }
    >
      {(data) => {
        if (!data.faktur.length) return <EmptyState judul="Belum ada invoice supplier" keterangan="Invoice supplier dicatat di menu Tagihan Supplier aplikasi Operasional." />;
        const kata = cari.trim().toLowerCase();
        const baris = data.faktur.filter(
          (f) => (!hanyaBelumLunas || !nol(f.sisa)) && (!kata || f.nomor.toLowerCase().includes(kata) || f.supplier.toLowerCase().includes(kata)),
        );
        return (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <KartuAngka label="Total tagihan" teks={data.total.total} />
              <KartuAngka label="Retur" teks={data.total.retur} />
              <KartuAngka label="Sudah dibayar" teks={data.total.dibayar} />
              <KartuAngka label="Sisa hutang" teks={data.total.sisa} tegas catatan={`${data.total.jumlah_dokumen} invoice`} />
            </div>
            <TandaCocok cocok={data.cocok_operasional} />
            <DaftarBaris kolom={KOLOM} baris={baris} minLebar="min-w-[1100px]" kosong="Tidak ada invoice yang cocok dengan pencarian." />
          </div>
        );
      }}
    </KerangkaPembelian>
  );
}
