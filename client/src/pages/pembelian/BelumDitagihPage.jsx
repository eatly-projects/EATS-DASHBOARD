// Pembelian › Barang Diterima Belum Ditagih (baca-saja): Tambah Stok yang dipilih "ditagih nanti" dan belum ada
// invoice supplier-nya. Totalnya = isi akun Hutang Pembelian Belum Ditagih (210203).
import { tanggal } from "@/shared/lib/format";
import { EmptyState } from "@/shared/ui/bits";
import { useBelumDitagih } from "@/entities/pembelian";
import { DaftarBaris, KartuAngka, KerangkaPembelian, TombolOperasional, Uang } from "./ui/bersama";

const KOLOM = [
  {
    judul: "Supplier",
    utama: true,
    isi: (b) => (
      <span className="flex flex-col">
        <span className="font-medium text-foreground">{b.supplier}</span>
        {b.lama && <span className="text-xs text-[hsl(var(--warning))]">Catatan lama: cara bayar belum dipilih</span>}
      </span>
    ),
  },
  { judul: "Diterima", isi: (b) => tanggal(b.tanggal) },
  { judul: "Umur", kanan: true, isi: (b) => `${b.umur_hari} hari` },
  { judul: "Nilai barang", kanan: true, isi: (b) => <Uang teks={b.total} /> },
  { judul: "Retur", kanan: true, isi: (b) => <Uang teks={b.retur} /> },
  { judul: "Belum ditagih", kanan: true, isi: (b) => <Uang teks={b.nilai} className="font-semibold" /> },
  { judul: "Tindakan", isi: (b) => <TombolOperasional url={b.url_operasional} /> },
];

export function BelumDitagihPage() {
  const q = useBelumDitagih();
  return (
    <KerangkaPembelian q={q} label="Barang diterima belum ditagih">
      {(data) =>
        !data.baris.length ? (
          <EmptyState judul="Semua barang yang diterima sudah ditagih supplier" keterangan="Tidak ada Tambah Stok yang menunggu invoice supplier." />
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
              <KartuAngka label="Total belum ditagih" teks={data.total.nilai} tegas catatan={`${data.total.jumlah} kali terima barang`} />
              {data.per_supplier.slice(0, 2).map((s) => (
                <KartuAngka key={s.supplier} label={s.supplier} teks={s.nilai} catatan={`${s.jumlah} kali terima barang`} />
              ))}
            </div>
            <p className="text-sm text-muted-foreground">
              Total ini harus sama dengan saldo akun Hutang Pembelian Belum Ditagih (210203) setelah jurnal otomatis pembelian berjalan.
              {data.total.lama > 0 && ` ${data.total.lama} catatan lama belum dipilih cara bayarnya di Operasional; dianggap ditagih nanti.`}
            </p>
            <DaftarBaris kolom={KOLOM} baris={data.baris} kosong="" />
          </div>
        )
      }
    </KerangkaPembelian>
  );
}
