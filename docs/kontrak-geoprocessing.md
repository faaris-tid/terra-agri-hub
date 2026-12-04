# Kontrak Geoprocessing

Status: G1-G5 sudah diimplementasikan dan dipakai backend; G6 belum. Diperbarui 4 Desember 2026. Mengacu pada [spesifikasi tahap 1](../spesifikasi_webgis_tahap_1.md).

Dokumen ini menetapkan **apa yang dijanjikan modul geoprocessing** kepada bagian server (FastAPI) dan WebGIS: nama fungsi, masukan, keluaran, dan aturan galat. Selama kontrak ini dipegang, kedua sisi bisa dikerjakan paralel.

## 1. Prinsip

1. **CRS tidak ditebak.** Bila CRS tidak pasti, hasilnya `perlu_konfirmasi` dan pengguna yang memutuskan.
2. **Fungsi murni.** Setiap modul berupa fungsi Python dengan masukan dan keluaran jelas. Pembungkus API dan antrean tugas dibuat di sisi server.
3. **Setiap hasil ukur membawa metode dan CRS** yang dipakai.
4. **Tidak mengubah file masukan.** Hasil selalu ditulis ke file baru.
5. **Satuan:** meter untuk panjang, meter persegi untuk luas (hektar tersedia sebagai properti).
6. **Koordinat vektor yang disimpan:** EPSG:4326, urutan `[lon, lat]`, sesuai spesifikasi bagian 5.

## 2. Daftar modul

| Kode | Modul | File | Tahap | Butuh antrean tugas |
|---|---|---|---|---|
| G1 | Inspeksi dan validasi file | `inspeksi.py` | 1 | Tidak |
| G2 | Reproyeksi vektor | `vector.py` | 1 | Tidak |
| G3 | Ortho ke COG | `cog.py` | 1 | **Ya** (berjalan lama) |
| G4 | Luas dan panjang | `measure.py` | 1 | Tidak |
| G5 | Ekspor | `vector.py` | 1 | Tidak |
| G6 | Jalur zigzag | `mission.py` | 1b | Tidak |

## 3. G1: Inspeksi file (sudah ditulis)

```python
inspeksi_file(path) -> HasilInspeksi
terapkan_konfirmasi(hasil, crs: str) -> HasilInspeksi
```

`HasilInspeksi`:

| Field | Arti |
|---|---|
| `path` | path file |
| `jenis` | `vektor`, `raster`, atau `tidak_dikenal` |
| `format` | contoh: `GeoJSON`, `Shapefile`, `GeoPackage`, `GeoTIFF` |
| `status` | `ok`, `perlu_konfirmasi`, atau `ditolak` |
| `crs` | contoh `EPSG:32748`; kosong bila belum pasti |
| `crs_wkt` | definisi CRS mentah dari file, bila ada |
| `masalah` | daftar pesan untuk ditampilkan ke pengguna |

Alur dengan WebGIS:

1. Pengguna mengunggah file, server memanggil `inspeksi_file`.
2. Status `ok`: lanjut ke G2 atau G3.
3. Status `perlu_konfirmasi`: WebGIS meminta pengguna memilih CRS, lalu server memanggil `terapkan_konfirmasi`.
4. Status `ditolak`: tampilkan `masalah` dan hentikan impor.

Perilaku per format:

| Format | `ok` bila | `perlu_konfirmasi` bila |
|---|---|---|
| GeoJSON | CRS dideklarasikan, atau koordinat dalam rentang derajat (diasumsikan EPSG:4326 sesuai RFC 7946) | koordinat di luar rentang derajat tanpa deklarasi, atau deklarasi tidak dikenali |
| Shapefile | `.prj` ada dan cocok dengan kode EPSG | `.prj` tidak ada, atau tidak cocok dengan EPSG mana pun |
| GeoPackage | semua layer memakai satu CRS EPSG | CRS tidak terdefinisi, kustom, atau berbeda antar layer |
| KML/KMZ | selalu (standarnya WGS84) | tidak pernah |
| GeoTIFF | membawa CRS yang cocok dengan kode EPSG | tidak membawa CRS, atau tidak cocok dengan EPSG mana pun |

Shapefile ditolak bila `.shx` atau `.dbf` hilang. GeoTIFF tanpa georeferensi ditolak.

## 4. G2: Reproyeksi vektor (sudah ditulis)

```python
reproyeksi_vektor(path_masuk, crs_sumber: str, path_keluar, *, layer=None, izinkan_timpa_crs=False) -> RingkasanTransformasi
```

- `crs_sumber` adalah CRS yang sudah dikonfirmasi (hasil G1 atau pilihan pengguna), format `EPSG:<kode>`.
- Fungsi memanggil G1 sendiri. File yang `ditolak` atau bukan vektor menghasilkan `ValueError`.
- **Bila file mendeklarasikan CRS yang berbeda dari `crs_sumber`, fungsi menolak** (`ValueError`), kecuali `izinkan_timpa_crs=True`. Ini mencegah CRS tertimpa diam-diam.
- Geometri tidak valid diperbaiki di CRS sumber sebelum reproyeksi, lalu dihitung.
- Keluaran: GeoJSON dalam EPSG:4326. File masukan tidak diubah, dan file keluaran tidak boleh sama dengan masukan.
- Hasil transformasi yang keluar dari rentang derajat ditolak (tanda CRS sumber salah).
- `RingkasanTransformasi`: `path_keluar`, `crs_sumber`, `crs_tujuan`, `transformasi` (nama dan akurasi dari PROJ), `jumlah_fitur`, `jumlah_geometri_diperbaiki`, `jumlah_geometri_kosong`. Isinya langsung dipakai untuk tabel `import_log`.
- GeoPackage dengan beberapa layer: pilih lewat parameter `layer`.

## 5. G3: Ortho/DSM ke COG (sudah ditulis)

```python
buat_cog(path_geotiff, jenis: "ortho" | "dsm", crs_sumber: str, path_keluar, *, crs_tujuan=None, kompresi=None, izinkan_timpa_crs=False) -> MetadataCOG
```

- Bila `crs_tujuan` kosong, CRS sumber dipertahankan. Server memakai bawaan `EPSG:3857`.
- File divalidasi lewat G1. CRS file yang berbeda dari `crs_sumber` ditolak kecuali `izinkan_timpa_crs=True`.

| Parameter | Nilai di kode |
|---|---|
| Ukuran ubin | 512 |
| Resampling overview | `AVERAGE` |
| Kompresi ortho | `WEBP` kualitas 85 (bawaan); `JPEG` YCbCr bila diminta lewat `kompresi` |
| Kompresi DSM | `DEFLATE` dengan predictor 2 (bawaan); `LERC` bila diminta |

`MetadataCOG`: `path_keluar`, `jenis`, `crs_asli`, `crs_keluar`, `lebar`, `tinggi`, `jumlah_band`, `jumlah_overview`, `ukuran_sebelum_bytes`, `ukuran_sesudah_bytes`, `kompresi`, `catatan`.

Server menjalankannya di proses terpisah (satu worker) dengan status `antri`, `berjalan`, `selesai`, `gagal`.

## 6. G4: Pengukuran (sudah ditulis)

```python
luas_geodesik(geometri) -> HasilUkur
luas_utm(geometri, zona: int, belahan: "N" | "S") -> HasilUkur
panjang_geodesik(geometri) -> HasilUkur
bandingkan_luas(geometri) -> dict
zona_utm_dari_geometri(geometri) -> (zona, belahan, catatan)
epsg_utm(zona, belahan) -> "EPSG:327xx"
```

- `geometri`: dict gaya GeoJSON dalam EPSG:4326. Jenis: Polygon, MultiPolygon (luas); LineString, MultiLineString (panjang).
- `HasilUkur`: `nilai`, `satuan` (`m2` atau `m`), `metode`, `crs`, `catatan`. Properti `hektar` untuk luas.
- **Metode utama: geodesik pada elipsoid WGS84.** UTM adalah pembanding untuk uji dan audit. Angka yang disimpan di `blok.luas_ha` berasal dari metode utama.
- Zona UTM yang didukung: 46 sampai 54, utara dan selatan.
- Geometri yang melintasi batas zona UTM menghasilkan `catatan` peringatan pada `bandingkan_luas`.
- Koordinat di luar rentang derajat ditolak (`ValueError`), sehingga data UTM tidak sengaja dihitung sebagai derajat.

## 7. G5: Ekspor (sudah ditulis)

```python
ekspor_vektor(path_geojson, format: "geojson" | "shapefile" | "gpkg", crs_tujuan: str, path_keluar, *, layer=None) -> RingkasanEkspor
```

- Masukan harus data EPSG:4326 (CRS penyimpanan). File dengan CRS lain ditolak.
- CRS tujuan diterapkan lewat transformasi eksplisit yang dicatat di ringkasan.
- **Shapefile:** hanya satu jenis geometri per file. Data campuran (misalnya poligon dan garis) atau GeometryCollection ditolak dengan saran memakai GeoPackage atau GeoJSON. Nama kolom lebih dari 10 karakter dipotong oleh format Shapefile, dan itu dicatat di `catatan`.
- **GeoPackage:** nama layer bawaan adalah nama file keluaran.
- `RingkasanEkspor`: `path_keluar`, `format`, `crs_asal`, `crs_tujuan`, `transformasi`, `jumlah_fitur`, `catatan`.

## 8. G6: Jalur zigzag, tahap 1b (belum ditulis)

```python
rencana_zigzag(batas_blok, lebar_kerja_m: float, arah_derajat: float, zona_larangan=None) -> JalurMisi
```

Detailnya disepakati setelah fondasi tahap 1 stabil.

## 9. Aturan galat

| Situasi | Perilaku |
|---|---|
| File tidak bisa dibaca atau rusak | status `ditolak` dengan pesan di `masalah` (G1) |
| Pustaka opsional belum terpasang | `DependensiHilang` (G1, GeoTIFF) atau `RuntimeError` (G4) |
| Koordinat di luar rentang derajat pada fungsi ukur | `ValueError` |
| Jenis geometri tidak sesuai fungsi | `ValueError` |
| Zona UTM di luar 46 sampai 54 | `ValueError` |

Sisi server mengubah galat ini menjadi respons API yang jelas bagi pengguna.

## 10. Pengujian

- Tes otomatis ada di `geoprocessing/tests/` dan memakai data fiktif yang dibuat di dalam tes.
- Titik uji acuan: kotak 1 km x 1 km pada UTM 48S harus bernilai sekitar 100 ha, dan selisih geodesik terhadap UTM pada blok kecil kurang dari 0,2 persen.
- Sebelum G4 dianggap selesai, bandingkan hasilnya dengan QGIS atau ArcMap pada satu blok kebun nyata (kriteria langkah 5 di spesifikasi). Selisihnya dicatat.

## 11. Hal yang masih terbuka

1. **Pemilihan WEBP atau JPEG** belum memeriksa dukungan GDAL; WEBP selalu dipakai kecuali diminta lain.
2. **Nodata dan kanal alpha:** untuk JPEG 4 band, `catatan` menyebut konversi ke 3 band, tetapi kode belum melakukan konversi itu secara eksplisit.
3. **Jumlah thread:** server membatasi `GDAL_NUM_THREADS`, tetapi `buat_cog` menyetel `ALL_CPUS` sehingga batas tersebut kemungkinan tidak berlaku.
4. **Metode luas yang disimpan:** usulan geodesik; `blok.luas_ha` saat ini diisi klien.
5. **DGN95 / TM-3 dan SRGI2013:** ditunda ke tahap lanjutan.
