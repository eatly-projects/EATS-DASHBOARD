// Pembelian › Penerimaan Barang (baca-saja): setiap Tambah Stok berharga di Operasional dalam rentang tanggal,
// beserta cara bayarnya (sudah ada invoice / dibayar tunai / ditagih nanti).
import { tanggal } from "@/shared/lib/format";
import { NAMA_JENIS_BARANG, NAMA_STATUS_BAYAR, usePenerimaanBarang } from "@/entities/pembelian";
import { DaftarBaris, KartuAngka, KerangkaPembelian, PilihRentang, TombolOperasional, Uang, useRentang } from "./ui/bersama";

const statusTeks = (b) => {
  if (b.batal) return "Dihapus";
  if (b.status_bayar === "ditagih") return `Invoice ${b.invoice_nomor ?? ""}`.trim();
  if (b.status_bayar === "tunai") return `Dibayar tunai${b.dibayar_dari ? ` · ${b.dibayar_dari}` : ""}`;
  return NAMA_STATUS_BAYAR[b.status_bayar] ?? b.status_bayar;
};

const KOLOM = [
  {
    judul: "Supplier",
    utama: true,
    isi: (b) => (
      <span className="flex flex-col">
        <span className="font-medium text-foreground">{b.supplier}</span>
        <span className="text-xs text-muted-foreground">
          {b.jumlah_barang} barang{b.po && ` · ${b.po}`}
        </span>
      </span>
    ),
  },
  { judul: "Tanggal", isi: (b) => tanggal(b.tanggal) },
  {
    judul: "Jenis barang",
    isi: (b) => (
      <span className="flex flex-col text-xs">
        {Object.entries(b.per_jenis).map(([j, v]) => (
          <span key={j}>
            {NAMA_JENIS_BARANG[j] ?? j}: <Uang teks={v} />
          </span>
        ))}
      </span>
    ),
  },
  { judul: "Nilai barang", kanan: true, isi: (b) => <Uang teks={b.total} className="font-semibold" /> },
  { judul: "Cara bayar", isi: statusTeks },
  { judul: "Tindakan", isi: (b) => <TombolOperasional url={b.url_operasional} /> },
];

export function PenerimaanBarangPage() {
  const [rentang, setRentang] = useRentang();
  const q = usePenerimaanBarang(rentang);
  return (
    <KerangkaPembelian q={q} label="Penerimaan barang" saringan={<PilihRentang id="penerimaan-barang" nilai={rentang} onUbah={setRentang} />}>
      {(data) => (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <KartuAngka label="Total barang diterima" teks={data.total.nilai} tegas catatan={`${data.total.jumlah} kali terima barang`} />
            <KartuAngka label="Sudah ada invoice" teks={data.total.per_status.ditagih} />
            <KartuAngka label="Dibayar tunai" teks={data.total.per_status.tunai} />
            <KartuAngka label="Ditagih nanti" teks={data.total.per_status.belum_ditagih} />
          </div>
          {data.total.per_status.lama && (
            <p className="text-sm text-muted-foreground">Catatan lama yang cara bayarnya belum dipilih: <Uang teks={data.total.per_status.lama} /></p>
          )}
          <DaftarBaris kolom={KOLOM} baris={data.baris} kosong="Tidak ada barang diterima di rentang tanggal ini." />
        </div>
      )}
    </KerangkaPembelian>
  );
}
