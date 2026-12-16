// HPP bulanan dari stok opname akhir bulan (rancangan "Pembelian di EATS" tahap G). Fungsi murni.
//
// Untuk setiap stok opname yang disetujui (tanggal mulai buku), dengan opname sebelumnya sebagai awal:
//   HPP per jenis = persediaan awal (opname sebelumnya) + barang diterima − retur (nilai stok)
//                   − persediaan akhir (opname ini)
// Jenis: bahan baku (termasuk barang jadi yang dibeli) dan packaging. Bahan kebersihan sudah menjadi beban
// saat diterima. Jurnal "HPP bulanan" bertanggal opname:
//   HPP positif   D Harga Pokok Penjualan   K Persediaan
//   HPP negatif   D Persediaan              K Harga Pokok Penjualan (stok bertambah tanpa pembelian; diperiksa)
// Karena dihitung dari angka Operasional (bukan saldo EATS), saldo persediaan EATS sesudah jurnal ini sama
// dengan nilai opname asal saldo awal persediaan = opname 31 Desember 2026 (menu Saldo Awal Pembelian).
import { dariSen } from "../../shared/uang.js";
import { baris } from "../jurnal-otomatis/susun.js";

const KELOMPOK = [
  { kunci: "persediaan_bahan_baku", jenis: ["bahan_baku", "barang_jadi"], nama: "bahan baku" },
  { kunci: "persediaan_packaging", jenis: ["packaging"], nama: "packaging" },
];
const NAMA_BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
const namaBulan = (t) => `${NAMA_BULAN[Number(t.slice(5, 7)) - 1]} ${t.slice(0, 4)}`;
const akhirBulan = (t) => {
  const [y, m] = t.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
};
const bulanBerikut = (b) => {
  const [y, m] = b.split("-").map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
};

/**
 * @returns {{ jurnal: object[], peringatan: object[], rincian: object[] }}
 *   rincian per opname: { opname_id, tanggal, awal_tanggal, per_kelompok: { kunci: { awal, masuk, retur, akhir, hpp } } } (teks rupiah)
 */
export function susunHppBulanan(p, { mulaiBuku, akun }) {
  const jurnal = [];
  const peringatan = [];
  const rincian = [];
  const ingat = (jenis, nomor, url_operasional, pesan) => peringatan.push({ jenis, nomor, url_operasional, pesan });
  const opname = [...p.persediaan].sort((a, b) => a.tanggal.localeCompare(b.tanggal) || String(a.dihitung_at).localeCompare(String(b.dihitung_at)));

  for (let n = 0; n < opname.length; n += 1) {
    const o = opname[n];
    if (o.tanggal < mulaiBuku) continue;
    const nomor = `HPP ${namaBulan(o.tanggal)}`;
    if (o.tanggal !== akhirBulan(o.tanggal)) ingat("opname_bukan_akhir_bulan", nomor, o.url_operasional, `Stok opname ${o.tanggal} bukan di akhir bulan. HPP tetap dihitung sampai tanggal opname itu.`);
    if (o.jumlah_tanpa_harga > 0) ingat("opname_tanpa_harga", nomor, o.url_operasional, `${o.jumlah_tanpa_harga} barang di stok opname ${o.tanggal} belum punya harga, jadi tidak ikut dinilai. HPP bulan ini bisa terlalu besar.`);
    const awal = opname[n - 1];
    if (!awal) {
      ingat("opname_awal_tidak_ada", nomor, o.url_operasional, `Tidak ada stok opname sebelum ${o.tanggal}, jadi HPP ${namaBulan(o.tanggal)} belum bisa dihitung.`);
      continue;
    }
    // Bulan tanpa opname di antara dua opname: HPP-nya tergabung ke opname ini.
    for (let b = bulanBerikut(awal.tanggal.slice(0, 7)); b < o.tanggal.slice(0, 7); b = bulanBerikut(b)) {
      if (`${b}-01` >= mulaiBuku) ingat("bulan_tanpa_opname", `HPP ${namaBulan(`${b}-01`)}`, null, `${namaBulan(`${b}-01`)} tidak punya stok opname; HPP-nya tergabung ke ${namaBulan(o.tanggal)}.`);
    }
    const dalam = (t) => t > awal.tanggal && t <= o.tanggal;
    const per = {};
    const isi = [];
    for (const k of KELOMPOK) {
      const masuk = p.penerimaan
        .filter((r) => !r.batal_at && dalam(r.tanggal))
        .flatMap((r) => r.baris)
        .filter((b) => k.jenis.includes(b.jenis))
        .reduce((s, b) => s + b.total, 0n);
      const retur = p.retur
        .filter((r) => !r.batal_at && dalam(r.tanggal))
        .flatMap((r) => r.baris)
        .filter((b) => k.jenis.includes(b.jenis))
        .reduce((s, b) => s + (b.nilai_persediaan ?? b.nilai), 0n);
      const nilaiAwal = k.jenis.reduce((s, j) => s + awal.per_jenis[j], 0n);
      const nilaiAkhir = k.jenis.reduce((s, j) => s + o.per_jenis[j], 0n);
      const hpp = nilaiAwal + masuk - retur - nilaiAkhir;
      per[k.kunci] = { awal: dariSen(nilaiAwal), masuk: dariSen(masuk), retur: dariSen(retur), akhir: dariSen(nilaiAkhir), hpp: dariSen(hpp) };
      if (hpp > 0n) isi.push(baris(akun("hpp"), hpp, 0n, { catatan: `Pemakaian ${k.nama}` }), baris(akun(k.kunci), 0n, hpp));
      if (hpp < 0n) {
        isi.push(baris(akun(k.kunci), -hpp, 0n), baris(akun("hpp"), 0n, -hpp, { catatan: `Stok ${k.nama} bertambah tanpa pembelian` }));
        ingat("hpp_minus", nomor, o.url_operasional, `${nomor}: stok ${k.nama} di opname lebih besar dari stok awal + pembelian (selisih ${dariSen(-hpp)}). Periksa stok opname atau Tambah Stok yang belum dicatat.`);
      }
    }
    rincian.push({ opname_id: o.id, tanggal: o.tanggal, awal_tanggal: awal.tanggal, url_operasional: o.url_operasional, per_kelompok: per });
    const bernilai = isi.filter((b) => b.debit > 0n || b.kredit > 0n);
    if (bernilai.length) {
      jurnal.push({ jenis: "hpp_bulanan", kejadian_id: o.id, nomor, tanggal: o.tanggal, url_operasional: o.url_operasional, keterangan: `${nomor} dari stok opname ${o.tanggal}`, baris: bernilai });
    }
  }
  return { jurnal, peringatan, rincian };
}
