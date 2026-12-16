// Pembelian › Pembayaran & Retur Pembelian (baca-saja): pembayaran ke supplier, retur pembelian, uang kembali
// dari supplier, dan koreksi nilai invoice dalam rentang tanggal. Pembayaran supplier TIDAK dicatat lagi di
// Kas & Bank EATS; jurnalnya dibuat otomatis.
import { tanggal } from "@/shared/lib/format";
import { usePembayaranRetur } from "@/entities/pembelian";
import { DaftarBaris, KartuAngka, KerangkaPembelian, PilihRentang, TombolOperasional, Uang, useRentang } from "./ui/bersama";

const kolomInvoice = (tambahan) => [
  {
    judul: "Invoice",
    utama: true,
    isi: (b) => (
      <span className="flex flex-col">
        <span className="font-medium text-foreground">{b.nomor}</span>
        <span className="text-xs text-muted-foreground">{b.supplier}</span>
      </span>
    ),
  },
  { judul: "Tanggal", isi: (b) => tanggal(b.tanggal) },
  ...tambahan,
  { judul: "Keadaan", isi: (b) => (b.batal ? "Dibatalkan" : "Aktif") },
  { judul: "Tindakan", isi: (b) => <TombolOperasional url={b.url_operasional} /> },
];

const KOLOM_BAYAR = kolomInvoice([
  { judul: "Dari", isi: (b) => b.dari },
  { judul: "Jumlah", kanan: true, isi: (b) => <Uang teks={b.jumlah} className="font-semibold" /> },
]);

const KOLOM_KEMBALI = kolomInvoice([
  { judul: "Masuk ke", isi: (b) => b.ke },
  { judul: "Jumlah", kanan: true, isi: (b) => <Uang teks={b.jumlah} className="font-semibold" /> },
]);

const KOLOM_KOREKSI = kolomInvoice([
  { judul: "Alasan", isi: (b) => `${b.alasan}${b.oleh ? ` (${b.oleh})` : ""}` },
  { judul: "Sebelum", kanan: true, isi: (b) => <Uang teks={b.sebelum} /> },
  { judul: "Sesudah", kanan: true, isi: (b) => <Uang teks={b.sesudah} /> },
  { judul: "Selisih", kanan: true, isi: (b) => <Uang teks={b.selisih} className="font-semibold" /> },
]);

const KOLOM_RETUR = [
  {
    judul: "Retur",
    utama: true,
    isi: (b) => (
      <span className="flex flex-col">
        <span className="font-medium text-foreground">{b.nomor}</span>
        <span className="text-xs text-muted-foreground">
          {b.supplier} · {b.invoice_nomor ? `invoice ${b.invoice_nomor}` : "belum ada invoice"}
        </span>
      </span>
    ),
  },
  { judul: "Tanggal", isi: (b) => tanggal(b.tanggal) },
  { judul: "Alasan", isi: (b) => b.alasan || "—" },
  { judul: "Harga beli", kanan: true, isi: (b) => <Uang teks={b.total} className="font-semibold" /> },
  { judul: "Nilai di stok", kanan: true, isi: (b) => (b.nilai_persediaan === null ? "Belum ada" : <Uang teks={b.nilai_persediaan} />) },
  { judul: "Selisih (ke HPP)", kanan: true, isi: (b) => (b.selisih === null ? "—" : <Uang teks={b.selisih} />) },
  { judul: "Keadaan", isi: (b) => (b.batal ? "Dibatalkan" : "Aktif") },
  { judul: "Tindakan", isi: (b) => <TombolOperasional url={b.url_operasional} /> },
];

function Bagian({ judul, children }) {
  return (
    <div className="space-y-2">
      <h2 className="text-sm font-semibold text-foreground">{judul}</h2>
      {children}
    </div>
  );
}

export function PembayaranReturPage() {
  const [rentang, setRentang] = useRentang();
  const q = usePembayaranRetur(rentang);
  return (
    <KerangkaPembelian q={q} label="Pembayaran dan retur pembelian" saringan={<PilihRentang id="pembayaran-retur" nilai={rentang} onUbah={setRentang} />}>
      {(data) => (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <KartuAngka label="Dibayar ke supplier" teks={data.total.pembayaran} tegas />
            <KartuAngka label="Retur pembelian" teks={data.total.retur} />
            <KartuAngka label="Uang kembali dari supplier" teks={data.total.pengembalian} />
            <KartuAngka label="Koreksi nilai invoice" teks={data.total.koreksi} />
          </div>
          <Bagian judul="Pembayaran ke supplier">
            <DaftarBaris kolom={KOLOM_BAYAR} baris={data.pembayaran} kosong="Tidak ada pembayaran ke supplier di rentang ini." />
          </Bagian>
          <Bagian judul="Retur pembelian">
            <DaftarBaris kolom={KOLOM_RETUR} baris={data.retur} minLebar="min-w-[1000px]" kosong="Tidak ada retur pembelian di rentang ini." />
          </Bagian>
          <Bagian judul="Uang kembali dari supplier">
            <DaftarBaris kolom={KOLOM_KEMBALI} baris={data.pengembalian} kosong="Tidak ada uang kembali dari supplier di rentang ini." />
          </Bagian>
          <Bagian judul="Koreksi nilai invoice">
            <DaftarBaris kolom={KOLOM_KOREKSI} baris={data.koreksi} minLebar="min-w-[1000px]" kosong="Tidak ada koreksi invoice di rentang ini." />
          </Bagian>
        </div>
      )}
    </KerangkaPembelian>
  );
}
