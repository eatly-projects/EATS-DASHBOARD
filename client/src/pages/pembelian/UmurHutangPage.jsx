// Pembelian › Umur Hutang (baca-saja): sisa hutang ke supplier per supplier, dikelompokkan menurut lama telatnya.
// Angkanya sama dengan Tagihan Supplier Operasional (sumber /hutang Operasional).
import { Fragment, useState } from "react";
import { FiChevronDown, FiChevronRight } from "react-icons/fi";
import { EmptyState } from "@/shared/ui/bits";
import { tanggal } from "@/shared/lib/format";
import { KELOMPOK_UMUR, NAMA_KELOMPOK } from "@/entities/umur-piutang";
import { useUmurHutang } from "@/entities/pembelian";
import { KartuAngka, KerangkaPembelian, TombolOperasional, Uang } from "./ui/bersama";
import { TandaCocok } from "./FakturPembelianPage";

const TELAT = new Set(["telat_1_30", "telat_31_60", "telat_lebih_60"]);

function FakturSupplier({ faktur }) {
  return (
    <ul className="space-y-2">
      {faktur.map((f) => (
        <li key={f.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-background p-2.5 text-sm">
          <span className="flex flex-col">
            <span className="font-medium text-foreground">{f.nomor}</span>
            <span className="text-xs text-muted-foreground">
              Invoice {tanggal(f.tanggal_invoice)} · Jatuh tempo {f.jatuh_tempo ? tanggal(f.jatuh_tempo) : "—"} · {NAMA_KELOMPOK[f.umur] ?? "Lunas"}
            </span>
          </span>
          <span className="flex items-center gap-3">
            <Uang teks={f.sisa} className="font-semibold" />
            <TombolOperasional url={f.url_operasional} />
          </span>
        </li>
      ))}
    </ul>
  );
}

export function UmurHutangPage() {
  const q = useUmurHutang();
  const [terbuka, setTerbuka] = useState(() => new Set());
  const alih = (k) =>
    setTerbuka((s) => {
      const baru = new Set(s);
      if (baru.has(k)) baru.delete(k);
      else baru.add(k);
      return baru;
    });

  return (
    <KerangkaPembelian q={q} label="Umur hutang">
      {(data) => {
        const ada = data.per_supplier.filter((s) => Number(s.sisa) > 0);
        if (!ada.length) return <EmptyState judul="Tidak ada hutang ke supplier" keterangan="Semua invoice supplier sudah lunas." />;
        const fakturSupplier = (s) => data.faktur.filter((f) => f.supplier === s.supplier && Number(f.sisa) > 0);
        return (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
              {KELOMPOK_UMUR.map((k) => (
                <KartuAngka key={k.kode} label={k.nama} teks={data.total.umur[k.kode]} peringatan={TELAT.has(k.kode)} />
              ))}
              <KartuAngka label="Total hutang" teks={data.total.sisa} tegas />
            </div>
            <TandaCocok cocok={data.cocok_operasional} />
            <div className="overflow-x-auto rounded-xl border border-border">
              <table className="w-full min-w-[960px] text-sm">
                <thead className="bg-muted/60 text-left text-xs text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2.5 font-medium">Supplier</th>
                    {KELOMPOK_UMUR.map((k) => (
                      <th key={k.kode} className="px-3 py-2.5 text-right font-medium">{k.nama}</th>
                    ))}
                    <th className="px-3 py-2.5 text-right font-medium">Total hutang</th>
                  </tr>
                </thead>
                <tbody>
                  {ada.map((s) => {
                    const buka = terbuka.has(s.supplier);
                    return (
                      <Fragment key={s.supplier}>
                        <tr className="border-t border-border">
                          <td className="px-3 py-2.5">
                            <button
                              type="button"
                              onClick={() => alih(s.supplier)}
                              aria-expanded={buka}
                              className="flex items-start gap-2 text-left font-medium text-foreground hover:text-[hsl(var(--primary))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--ring))]"
                            >
                              {buka ? <FiChevronDown className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> : <FiChevronRight className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />}
                              <span>
                                {s.supplier}
                                <span className="block text-xs font-normal text-muted-foreground">{fakturSupplier(s).length} invoice belum lunas</span>
                              </span>
                            </button>
                          </td>
                          {KELOMPOK_UMUR.map((k) => (
                            <td key={k.kode} className="whitespace-nowrap px-3 py-2.5 text-right"><Uang teks={s.umur[k.kode]} /></td>
                          ))}
                          <td className="whitespace-nowrap px-3 py-2.5 text-right"><Uang teks={s.sisa} className="font-semibold" /></td>
                        </tr>
                        {buka && (
                          <tr className="bg-muted/30">
                            <td colSpan={KELOMPOK_UMUR.length + 2} className="px-3 pb-3 pt-1">
                              <FakturSupplier faktur={fakturSupplier(s)} />
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        );
      }}
    </KerangkaPembelian>
  );
}
