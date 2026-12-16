// Pembelian › HPP Bulanan (tahap G): HPP setiap bulan dari stok opname akhir bulan di Operasional.
//   HPP = persediaan awal (opname bulan lalu) + barang diterima − retur − persediaan akhir (opname bulan ini)
// Angkanya sama dengan jurnal "HPP bulanan" yang dibuat otomatis. Baca-saja.
import { tanggal } from "@/shared/lib/format";
import { EmptyState } from "@/shared/ui/bits";
import { useHppBulanan } from "@/entities/pembelian";
import { KerangkaPembelian, TombolOperasional, Uang } from "./ui/bersama";
import { DaftarCatatan, Keterangan } from "./CekPembelianPage";

const KELOMPOK = [
  { kunci: "persediaan_bahan_baku", nama: "Bahan baku" },
  { kunci: "persediaan_packaging", nama: "Packaging" },
];
const BARIS = [
  { kunci: "awal", nama: "Persediaan awal (opname sebelumnya)" },
  { kunci: "masuk", nama: "+ Barang diterima" },
  { kunci: "retur", nama: "− Retur ke supplier (nilai stok)" },
  { kunci: "akhir", nama: "− Persediaan akhir (opname ini)" },
  { kunci: "hpp", nama: "= HPP", tegas: true },
];
const NAMA_BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
const namaBulan = (t) => `${NAMA_BULAN[Number(t.slice(5, 7)) - 1]} ${t.slice(0, 4)}`;

function KartuBulan({ b }) {
  return (
    <div className="space-y-3 rounded-xl border border-border bg-background p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-semibold text-foreground">HPP {namaBulan(b.tanggal)}</p>
          <p className="text-xs text-muted-foreground">
            Stok opname {tanggal(b.awal_tanggal)} sampai {tanggal(b.tanggal)}
          </p>
        </div>
        <TombolOperasional url={b.url_operasional} />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[480px] text-sm">
          <thead className="text-left text-xs text-muted-foreground">
            <tr>
              <th className="py-1.5 font-medium">Hitungan</th>
              {KELOMPOK.map((k) => (
                <th key={k.kunci} className="py-1.5 text-right font-medium">{k.nama}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {BARIS.map((r) => (
              <tr key={r.kunci} className={r.tegas ? "border-t border-border font-semibold" : ""}>
                <td className="py-1.5">{r.nama}</td>
                {KELOMPOK.map((k) => (
                  <td key={k.kunci} className="py-1.5 text-right">
                    <Uang teks={b.per_kelompok[k.kunci][r.kunci]} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Isi({ data }) {
  if (data.keadaan !== "siap") return <Keterangan pesan={data.pesan} />;
  return (
    <div className="space-y-4">
      {data.pratinjau && (
        <Keterangan pesan={`Pratinjau sejak ${tanggal(data.dari)}: buku EATS dimulai ${tanggal(data.mulai)}, jadi HPP ini belum dijurnal. Bandingkan dengan Accurate.`} />
      )}
      <DaftarCatatan butir={data.peringatan} />
      {data.bulan.length ? (
        data.bulan.map((b) => <KartuBulan key={b.opname_id} b={b} />)
      ) : (
        <EmptyState judul="Belum ada HPP yang bisa dihitung" keterangan="HPP dihitung dari dua stok opname berurutan yang sudah disetujui di Operasional." />
      )}
    </div>
  );
}

export function HppBulananPage() {
  const q = useHppBulanan();
  return (
    <KerangkaPembelian q={q} label="HPP bulanan">
      {(data) => <Isi data={data} />}
    </KerangkaPembelian>
  );
}
