// Pengaturan › Pemetaan Operasional: akun, lini bisnis, dan rekening yang dipakai jurnal otomatis dari
// aplikasi Operasional (spec §5.3). Perubahan berlaku pada sinkron berikutnya.
import { useState } from "react";
import { FiSave } from "react-icons/fi";
import { EmptyState, ErrorState, Skeleton } from "@/shared/ui/bits";
import { Label } from "@/shared/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { FormDokumen } from "@/widgets/daftar-form/ui/FormDokumen";
import { PilihAkun } from "@/features/pilih-akun/ui/PilihAkun";
import { useDaftarAkun } from "@/entities/akun";
import { useDaftarDepartemen } from "@/entities/departemen";
import { usePemetaanOperasional, useSimpanPemetaan } from "@/entities/jurnal-otomatis";
import { usePreferensi } from "@/entities/preferensi";

const PETUNJUK_AKUN = {
  piutang: "Tagihan klien dari CO dan invoice PO.",
  penjualan: "Nilai barang yang ditagihkan.",
  diskon: "Potongan harga di CO atau invoice PO.",
  ongkir: "Ongkos kirim yang ditagihkan ke klien.",
  lainnya: "Biaya lain yang ditagihkan ke klien.",
  retur: "Nota Retur dari aplikasi Operasional.",
  kas_tunai: "Pembayaran, pengembalian uang, dan belanja tunai.",
  persediaan_bahan_baku: "Bahan masakan (dan barang jadi) yang diterima dari supplier.",
  persediaan_packaging: "Kemasan yang diterima dari supplier.",
  beban_kebersihan: "Bahan kebersihan: langsung menjadi beban saat diterima.",
  hutang_belum_ditagih: "Barang sudah diterima, invoice supplier belum datang.",
  utang_usaha: "Invoice supplier yang belum dibayar.",
  ongkir_pembelian: "Ongkos kirim di invoice supplier dan koreksi yang menaikkan invoice.",
  diskon_pembelian: "Potongan di invoice supplier dan koreksi yang menurunkan invoice.",
  lainnya_pembelian: "Biaya lain di invoice supplier.",
  hpp: "Pemakaian bahan bulanan dari stok opname, dan selisih nilai retur pembelian.",
};
const TANPA = "tanpa";
/** "2027-01-31" → "31 Januari 2027". */
const tanggalPanjang = (t) => new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${t}T00:00:00Z`));
const OTOMATIS = "otomatis";

/** Bentuk isian dari jawaban server. */
const dariData = (d) => ({
  akun: Object.fromEntries(d.akun.map((a) => [a.kunci, { id: a.akun_id, nama: a.akun_nama }])),
  segmen: Object.fromEntries(d.segmen.map((s) => [s.kunci, s.departemen_id])),
  rekening: Object.fromEntries(d.rekening.map((r) => [r.id, r.akun_id])),
});
/** Isi body PUT (tanpa nama akun). */
const keBody = (isian) => ({
  akun: Object.fromEntries(Object.entries(isian.akun).filter(([, a]) => a.id).map(([k, a]) => [k, a.id])),
  segmen: isian.segmen,
  rekening: isian.rekening,
});

function Baris({ label, htmlFor, petunjuk, children }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {petunjuk && <p className="text-xs text-muted-foreground">{petunjuk}</p>}
    </div>
  );
}

const namaRekening = (r) => (r.nomor_akhir ? `${r.bank || "Bank"} nomor akhir ${r.nomor_akhir}` : r.bank || "Rekening tanpa nama");

export function PemetaanOperasionalPage() {
  const q = usePemetaanOperasional();
  const simpan = useSimpanPemetaan();
  const departemen = useDaftarDepartemen({ aktif: true });
  const akun = useDaftarAkun({ aktif: true });
  const kunciSampai = usePreferensi().data?.kunci_sampai ?? null;
  const [isian, setIsian] = useState(null);
  const [awal, setAwal] = useState(null);
  if (q.data && !isian) {
    setIsian(dariData(q.data));
    setAwal(dariData(q.data));
  }

  if (q.isError) return <ErrorState pesan={q.error?.message} />;
  if (!isian) return <Skeleton className="h-72 w-full rounded-xl" />;

  const rekeningBank = (akun.data ?? []).filter((a) => a.tipe === "kas_bank" && !a.punya_anak);
  const berubah = JSON.stringify(keBody(isian)) !== JSON.stringify(keBody(awal));
  const ubah = (bagian, kunci, nilai) => setIsian((x) => ({ ...x, [bagian]: { ...x[bagian], [kunci]: nilai } }));
  const tekanSimpan = () =>
    simpan.mutate(keBody(isian), {
      onSuccess: (data) => {
        setIsian(dariData(data));
        setAwal(dariData(data));
      },
    });

  return (
    <FormDokumen
      tab={[
        {
          kunci: "akun",
          judul: "Akun untuk jurnal otomatis",
          isi: (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">
                Penjualan, retur, dan pembayaran dari aplikasi Operasional dibukukan ke akun di bawah ini. Perubahan berlaku pada sinkron
                berikutnya, termasuk untuk bulan yang sudah dibukukan.
              </p>
              <div className="grid gap-4 md:grid-cols-2">
                {q.data.akun.map((a) => (
                  <Baris key={a.kunci} label={a.label} htmlFor={`pemetaan-${a.kunci}`} petunjuk={PETUNJUK_AKUN[a.kunci]}>
                    <PilihAkun
                      id={`pemetaan-${a.kunci}`}
                      tipe={a.tipe_boleh}
                      value={isian.akun[a.kunci].id}
                      label={isian.akun[a.kunci].nama}
                      onChange={(x) => ubah("akun", a.kunci, { id: x.id, nama: `${x.kode} ${x.nama}` })}
                    />
                  </Baris>
                ))}
              </div>
            </div>
          ),
        },
        {
          kunci: "lini",
          judul: "Lini bisnis",
          isi: (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">Lini bisnis di aplikasi Operasional dipasangkan ke lini bisnis (departemen) di EATS.</p>
              <div className="grid gap-4 md:grid-cols-2">
                {q.data.segmen.map((s) => (
                  <Baris key={s.kunci} label={`Lini bisnis ${s.label} di Operasional`} htmlFor={`pemetaan-segmen-${s.kunci}`}>
                    <Select value={isian.segmen[s.kunci] ?? TANPA} onValueChange={(v) => ubah("segmen", s.kunci, v === TANPA ? null : v)}>
                      <SelectTrigger id={`pemetaan-segmen-${s.kunci}`}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={TANPA}>Tanpa lini bisnis</SelectItem>
                        {(departemen.data ?? []).map((d) => (
                          <SelectItem key={d.id} value={d.id}>
                            {d.nama}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Baris>
                ))}
              </div>
            </div>
          ),
        },
        {
          kunci: "rekening",
          judul: "Rekening dari aplikasi Operasional",
          isi: !q.data.rekening.length ? (
            <EmptyState
              judul="Belum ada rekening dari aplikasi Operasional"
              keterangan="Daftar rekening terisi setelah sinkron atau pratinjau pertama di menu Penjualan › Jurnal Otomatis."
            />
          ) : (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">
                Pilih akun Kas & Bank untuk setiap rekening. "Otomatis" memakai akun dengan nama bank dan 4 angka terakhir yang sama.
              </p>
              <div className="grid gap-4 md:grid-cols-2">
                {q.data.rekening.map((r) => (
                  <Baris
                    key={r.id}
                    label={namaRekening(r)}
                    htmlFor={`pemetaan-rekening-${r.id}`}
                    petunjuk={!isian.rekening[r.id] && !r.otomatis_id ? "Belum dipasangkan. Sinkron berhenti sampai rekening ini dipasangkan." : null}
                  >
                    <Select value={isian.rekening[r.id] ?? OTOMATIS} onValueChange={(v) => ubah("rekening", r.id, v === OTOMATIS ? null : v)}>
                      <SelectTrigger id={`pemetaan-rekening-${r.id}`}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={OTOMATIS}>{r.otomatis_nama ? `Otomatis: ${r.otomatis_nama}` : "Otomatis: belum ada yang cocok"}</SelectItem>
                        {rekeningBank.map((a) => (
                          <SelectItem key={a.id} value={a.id}>
                            {a.kode} {a.nama}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Baris>
                ))}
              </div>
            </div>
          ),
        },
      ]}
      catatan={
        kunciSampai
          ? `Transaksi sampai ${tanggalPanjang(kunciSampai)} sudah dikunci. Jurnal otomatis bulan-bulan itu ikut ditulis ulang dengan pemetaan baru pada sinkron berikutnya, dan muncul pemberitahuan.`
          : null
      }
      aksi={[
        {
          kunci: "simpan",
          label: "Simpan pemetaan",
          labelMemuat: "Menyimpan…",
          ikon: FiSave,
          nada: "utama",
          onClick: tekanSimpan,
          nonaktif: !berubah,
          memuat: simpan.isPending,
        },
      ]}
    />
  );
}
