// Daftar invoice Penerimaan Penjualan: tabel di layar lebar (dengan baris total), kartu di HP dan tablet.
// Setiap invoice punya tombol "Buka di Operasional" dan tautan halaman terkaitnya.
import { Fragment } from "react";
import { FiExternalLink } from "react-icons/fi";
import { Button } from "@/shared/ui/button";
import { formatRupiah } from "@/shared/lib/uang";
import { tanggal } from "@/shared/lib/format";
import { cn } from "@/shared/lib/cn";
import { NAMA_STATUS } from "@/entities/penerimaan-penjualan";

const JENIS = { co: "Invoice CO", invoice_po: "Invoice PO", invoice_tanpa_co: "Invoice tanpa CO" };
const nol = (teks) => !teks || Number(teks) === 0;

function Uang({ teks, className }) {
  return <span className={cn("tabular-nums", nol(teks) && "text-muted-foreground", className)}>{formatRupiah(teks)}</span>;
}

const WARNA_STATUS = {
  belum: "border-destructive/25 bg-destructive/10 text-destructive",
  sebagian: "border-[hsl(var(--warning))]/30 bg-[hsl(var(--warning))]/10 text-foreground",
  lunas: "border-[hsl(var(--success))]/25 bg-[hsl(var(--success))]/10 text-[hsl(var(--success))]",
  harus_dikembalikan: "border-[hsl(var(--warning))]/30 bg-[hsl(var(--warning))]/10 text-foreground",
};

function LencanaBayar({ status }) {
  return (
    <span className={cn("inline-flex w-fit items-center rounded-full border px-2 py-0.5 text-xs font-medium", WARNA_STATUS[status] ?? "border-border bg-muted")}>
      {NAMA_STATUS[status] ?? status}
    </span>
  );
}

function TombolOperasional({ url }) {
  if (!url) return null;
  return (
    <Button asChild variant="outline" size="sm" className="gap-2 whitespace-nowrap hover:bg-muted hover:text-foreground">
      <a href={url} target="_blank" rel="noopener noreferrer">
        <FiExternalLink className="h-4 w-4" aria-hidden /> Buka di Operasional
      </a>
    </Button>
  );
}

const KELAS_TAUTAN = "inline-flex items-center gap-1 whitespace-nowrap text-xs font-medium text-[hsl(var(--primary))] hover:underline";

/** Versi tabel: tautan teks di bawah nomor invoice (tanpa kolom sendiri, supaya tabel muat di layar). */
function TautanTeks({ b }) {
  const semua = [
    ...(b.url_operasional ? [{ label: "Buka di Operasional", url: b.url_operasional }] : []),
    ...b.url_terkait.filter((u) => u.url !== b.url_operasional),
  ];
  return semua.map((u) => (
    <a key={u.url} href={u.url} target="_blank" rel="noopener noreferrer" className={KELAS_TAUTAN}>
      <FiExternalLink className="h-3 w-3" aria-hidden /> {u.label}
    </a>
  ));
}

/** Tombol halaman utama di Operasional, ditambah tautan halaman terkait (mis. setiap PO di invoice gabungan). */
function Tautan({ b }) {
  const lain = b.url_terkait.filter((u) => u.url !== b.url_operasional);
  return (
    <span className="flex flex-col items-start gap-1.5">
      <TombolOperasional url={b.url_operasional} />
      {lain.map((u) => (
        <a
          key={u.url}
          href={u.url}
          target="_blank"
          rel="noopener noreferrer"
          className={KELAS_TAUTAN}
        >
          <FiExternalLink className="h-3 w-3" aria-hidden /> {u.label}
        </a>
      ))}
    </span>
  );
}

function NomorInvoice({ b, tautan }) {
  const keterangan = [JENIS[b.jenis_dokumen] ?? b.jenis_dokumen];
  if (b.jenis_dokumen === "co" && b.ada_invoice && b.nomor_dokumen !== b.nomor_invoice) keterangan.push(`CO ${b.nomor_dokumen}`);
  if (b.po_klien.length) keterangan.push(`PO klien ${b.po_klien.join(", ")}`);
  return (
    <span className="flex flex-col gap-1">
      <span className="whitespace-nowrap font-medium text-foreground">{b.ada_invoice ? b.nomor_invoice : `CO ${b.nomor_dokumen}`}</span>
      <span className="text-xs text-muted-foreground">{b.ada_invoice ? keterangan.join(", ") : "Belum ada invoice"}</span>
      {b.invoice_lain.map((i) => (
        <span key={i.nomor} className="text-xs text-muted-foreground">
          Invoice lain: {i.nomor} ({tanggal(i.tanggal)})
        </span>
      ))}
      <LencanaBayar status={b.status} />
      {tautan && <TautanTeks b={b} />}
    </span>
  );
}

const namaPelanggan = (p) => (p.kode ? `${p.kode} · ${p.nama}` : p.nama);

/** Jumlah yang dibayar, lalu setiap pembayaran: tanggal dan rekening tujuannya (dari Operasional §105). */
function Dibayarkan({ b }) {
  return (
    <span className="flex flex-col items-end gap-0.5">
      <Uang teks={b.dibayar} />
      {(b.pembayaran ?? []).map((p, i) => (
        <span key={i} className="text-xs text-muted-foreground">
          {formatRupiah(p.jumlah)}, {tanggal(p.tanggal)}, {p.keterangan}
        </span>
      ))}
      {!nol(b.dikembalikan) && <span className="text-xs text-muted-foreground">Dikembalikan {formatRupiah(b.dikembalikan)}</span>}
    </span>
  );
}

function BelumKirim({ b }) {
  return (
    <span className="flex flex-col items-end gap-0.5">
      <Uang teks={b.belum_kirim} />
      {b.hardcopy_dikirim_at && <span className="text-xs text-muted-foreground">Dikirim {tanggal(b.hardcopy_dikirim_at)}</span>}
    </span>
  );
}

function Outstanding({ b }) {
  return (
    <span className="flex flex-col items-end gap-0.5">
      <Uang teks={b.outstanding} className="font-semibold" />
      {!nol(b.retur) && <span className="text-xs text-muted-foreground">Sudah dikurangi retur {formatRupiah(b.retur)}</span>}
      {!nol(b.harus_dikembalikan) && (
        <span className="text-xs font-medium text-[hsl(var(--warning))]">Harus dikembalikan {formatRupiah(b.harus_dikembalikan)}</span>
      )}
    </span>
  );
}

const KEPALA_KANAN = ["Total", "Dibayarkan", "Outstanding", "Invoice kertas belum dikirim"];

export function DaftarInvoice({ baris, total }) {
  return (
    <>
      <div className="hidden overflow-x-auto rounded-xl border border-border lg:block">
        <table className="w-full min-w-[960px] text-sm">
          <thead className="bg-muted/60 text-left text-xs text-muted-foreground">
            <tr>
              {["Nomor invoice", "Pelanggan", "Tanggal invoice", "Jatuh tempo"].map((j) => (
                <th key={j} scope="col" className="px-3 py-2.5 font-medium">{j}</th>
              ))}
              {KEPALA_KANAN.map((j) => (
                <th key={j} scope="col" className="px-3 py-2.5 text-right font-medium">{j}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {baris.map((b) => (
              <tr key={b.kunci} className="border-t border-border align-top">
                <td className="px-3 py-2.5"><NomorInvoice b={b} tautan /></td>
                <td className="px-3 py-2.5">{namaPelanggan(b.pelanggan)}</td>
                <td className="whitespace-nowrap px-3 py-2.5">{tanggal(b.tanggal_invoice)}</td>
                <td className="whitespace-nowrap px-3 py-2.5">{tanggal(b.jatuh_tempo)}</td>
                <td className="whitespace-nowrap px-3 py-2.5 text-right"><Uang teks={b.total} /></td>
                <td className="min-w-[200px] px-3 py-2.5 text-right"><Dibayarkan b={b} /></td>
                <td className="whitespace-nowrap px-3 py-2.5 text-right"><Outstanding b={b} /></td>
                <td className="whitespace-nowrap px-3 py-2.5 text-right"><BelumKirim b={b} /></td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-border bg-muted/40 font-semibold">
              <th scope="row" colSpan={4} className="px-3 py-2.5 text-left">
                Total {total.jumlah_invoice} invoice
              </th>
              <td className="whitespace-nowrap px-3 py-2.5 text-right"><Uang teks={total.total} /></td>
              <td className="whitespace-nowrap px-3 py-2.5 text-right"><Uang teks={total.dibayar} /></td>
              <td className="whitespace-nowrap px-3 py-2.5 text-right"><Uang teks={total.outstanding} /></td>
              <td className="whitespace-nowrap px-3 py-2.5 text-right"><Uang teks={total.belum_kirim} /></td>
            </tr>
          </tfoot>
        </table>
      </div>

      <ul className="space-y-3 lg:hidden">
        {baris.map((b) => {
          const isi = [
            ["Pelanggan", namaPelanggan(b.pelanggan)],
            ["Tanggal invoice", tanggal(b.tanggal_invoice)],
            ["Jatuh tempo", tanggal(b.jatuh_tempo)],
            ["Total", <Uang key="t" teks={b.total} />],
            ["Dibayarkan", <Dibayarkan key="d" b={b} />],
            ["Invoice kertas belum dikirim", <BelumKirim key="k" b={b} />],
          ];
          return (
            <li key={b.kunci} className="space-y-3 rounded-xl border border-border bg-card p-3">
              <div className="flex items-start justify-between gap-3">
                <NomorInvoice b={b} />
                <span className="flex flex-col items-end gap-0.5 text-right">
                  <span className="text-xs text-muted-foreground">Outstanding</span>
                  <Outstanding b={b} />
                </span>
              </div>
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-sm">
                {isi.map(([k, v]) => (
                  <Fragment key={k}>
                    <dt className="text-muted-foreground">{k}</dt>
                    <dd className="text-right">{v}</dd>
                  </Fragment>
                ))}
              </dl>
              <Tautan b={b} />
            </li>
          );
        })}
      </ul>
    </>
  );
}
