// Pembelian › Saldo Awal Pembelian (tahap F): angka saldo awal per 31 Desember 2026 dari aplikasi Operasional
// untuk Utang Usaha, Hutang Pembelian Belum Ditagih, dan Persediaan (bahan baku, packaging), beserta rinciannya,
// dibandingkan dengan saldo awal yang sudah diisi di EATS. Halaman ini tidak mengisi apa pun: saldo awal tetap
// diisi Finance di Buku Besar › Akun Perkiraan.
import { tanggal } from "@/shared/lib/format";
import { useSaldoAwalPembelian } from "@/entities/pembelian";
import { DaftarBaris, KerangkaPembelian, TombolOperasional, Uang } from "./ui/bersama";
import { DaftarCatatan, JUDUL_SALDO, KartuSaldo, Keterangan } from "./CekPembelianPage";

const KOLOM = [
  {
    judul: "Dokumen",
    utama: true,
    isi: (b) => (
      <span className="flex flex-col">
        <span className="font-medium text-foreground">{b.nomor}</span>
        <span className="text-xs text-muted-foreground">{b.supplier}</span>
      </span>
    ),
  },
  { judul: "Tanggal", isi: (b) => tanggal(b.tanggal) },
  { judul: "Nilai", kanan: true, isi: (b) => <Uang teks={b.nilai} className="font-semibold" /> },
  { judul: "Tindakan", isi: (b) => <TombolOperasional url={b.url_operasional} /> },
];

function Isi({ data }) {
  if (data.keadaan !== "siap") return <Keterangan pesan={data.pesan} />;
  return (
    <div className="space-y-5">
      <Keterangan
        pesan={
          data.sementara
            ? `Angka sementara per hari ini (${tanggal(data.per)}). Angka akhirnya per ${tanggal(data.tanggal_saldo_awal)}, setelah stok opname akhir Desember disetujui.`
            : `Saldo awal per ${tanggal(data.tanggal_saldo_awal)}. Isi angka "Menurut Operasional" di Buku Besar › Akun Perkiraan › Saldo Awal untuk setiap akun di bawah.`
        }
      />
      <div className="grid gap-3 md:grid-cols-2">
        {Object.entries(data.saldo).map(([k, s]) => (
          <KartuSaldo key={k} judul={JUDUL_SALDO[k] ?? k} s={s} labelEats="Sudah tercatat di EATS" />
        ))}
      </div>
      {data.rincian.opname && (
        <p className="text-sm text-muted-foreground">
          Persediaan dari stok opname {tanggal(data.rincian.opname.tanggal)}. Bahan kebersihan tidak dihitung sebagai persediaan (langsung beban).
        </p>
      )}
      <DaftarCatatan butir={data.peringatan} />
      <div className="space-y-2">
        <h2 className="text-sm font-semibold text-foreground">Rincian Utang Usaha (invoice supplier yang belum lunas)</h2>
        <DaftarBaris kolom={KOLOM} baris={data.rincian.utang.baris} minLebar="min-w-[640px]" kosong="Tidak ada hutang ke supplier." />
      </div>
      <div className="space-y-2">
        <h2 className="text-sm font-semibold text-foreground">Rincian barang diterima belum ditagih</h2>
        <DaftarBaris kolom={KOLOM} baris={data.rincian.belum_ditagih.baris} minLebar="min-w-[640px]" kosong="Semua barang yang diterima sudah ditagih." />
      </div>
    </div>
  );
}

export function SaldoAwalPembelianPage() {
  const q = useSaldoAwalPembelian();
  return (
    <KerangkaPembelian q={q} label="Saldo awal pembelian">
      {(data) => <Isi data={data} />}
    </KerangkaPembelian>
  );
}
