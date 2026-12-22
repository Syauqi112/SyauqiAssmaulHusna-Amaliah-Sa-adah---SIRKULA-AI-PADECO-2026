# SIRKULA-AI: Multi-Tier Bio-Thermal Food Rescue Ecosystem

Platform terintegrasi penyelamatan pangan berlebih berbasis Vision AI multimodal, kalkulasi pembusukan dinamis (Arrhenius/Q10), PostGIS spatial dispatching, sinkronisasi real-time WebSocket, dan verifikasi serah-terima kriptografis HMAC QR.

---

## 1. Panduan menjalankan SIRKULA-AI

**Tim pengembang** · Amaliah Sa'adah dan Syauqi Assmaul Husna

Untuk mencoba website, ikuti langkah A dan B. Untuk mencoba aplikasi di HP, lanjutkan ke C. Gunakan [daftar akun demo](#2-akun-demo) dan [skenario pengujian](#uji-alur) setelah layanan siap.

### A. Siapkan komputer

- Untuk web dan backend, pasang Docker Desktop dengan Docker Compose v2 dan jalankan Docker Desktop.
- Untuk mobile, gunakan Node.js 24, pnpm 12.18.0 sesuai `mobile/package.json` dan Expo Go yang mendukung **Expo SDK 52**. Jika HP tidak mendukung versi ini, gunakan emulator yang sesuai atau pratinjau browser pada langkah C.
- Siapkan internet untuk mengunduh dependensi dan mengakses layanan AI. Contoh perintah memakai PowerShell di Windows.

Buka terminal di folder yang berisi `docker-compose.yml`. Jika membuka paket lomba dari folder `Lomba_Padeco`, jalankan perintah berikut. Lewati jika sudah berada di `sirkula-ai`.

```powershell
cd .\SourceCode\sirkula-ai
```

### B. Jalankan website dan backend

Buat konfigurasi lokal jika belum ada. Perintah ini mempertahankan konfigurasi yang sudah ada.

```powershell
if (!(Test-Path .env)) { Copy-Item .env.example .env }
```

Untuk mencoba analisis foto dengan Gemini, isi `GEMINI_API_KEY` dan pilih `GEMINI_MODEL` yang tersedia di akun Anda pada `.env` utama. Nilai contoh tidak menjamin analisis berhasil. Simpan kunci penyedia AI hanya di backend. Jangan sertakan `.env` saat membagikan proyek.

```powershell
docker compose config --services
docker compose up -d --build
docker compose ps
```

Tunggu sampai `postgres`, `redis`, `backend` dan `frontend` berstatus `healthy`. Backend menjalankan migrasi dan pengisian akun demo saat mulai. **Tidak perlu menjalankan reset database** untuk penggunaan normal.

| Buka di komputer | Hasil yang diharapkan |
|---|---|
| [Website](http://localhost:3000) | Halaman awal SIRKULA-AI. Klik **Masuk** dan gunakan akun donor. |
| [Daftar aktor](http://localhost:4000/api/v1/auth/actors) | Respons JSON berisi akun yang tersedia. |
| [Dokumentasi API](http://localhost:4000/api/docs) | Swagger untuk memeriksa endpoint backend. |

Biarkan Docker berjalan selama demo. Panduan [web lokal tanpa container frontend](web/README.md#5-menjalankan-aplikasi-web) tersedia untuk pengembangan.

### C. Jalankan aplikasi mobile

Buka terminal kedua di folder `sirkula-ai`. Pastikan HP dan komputer terhubung ke Wi-Fi yang sama.

```powershell
node -v
npm install -g pnpm@12.18.0
cd mobile
pnpm install
if (!(Test-Path .env)) { Copy-Item .env.example .env }
ipconfig
```

Lewati instalasi global jika pnpm yang sesuai sudah tersedia. Cari **IPv4 Address** pada adaptor Wi-Fi aktif, misalnya `192.168.1.10`. Ubah dua alamat di `mobile/.env` sesuai IP komputer. Jangan menambahkan `/api/v1` pada alamat dasar.

```dotenv
EXPO_PUBLIC_API_URL=http://192.168.1.10:4000
EXPO_PUBLIC_SOCKET_URL=http://192.168.1.10:4000
EXPO_PUBLIC_USE_MOCK=false
```

1. Di browser HP, buka `http://192.168.1.10:4000/api/v1/auth/actors` dengan IP Anda. Jika daftar akun muncul, HP sudah bisa menjangkau backend.
2. Dari folder `mobile`, jalankan perintah berikut dan biarkan terminal terbuka.

```powershell
pnpm exec expo start --lan --clear
```

3. Pindai QR dari terminal dengan Expo Go di Android atau Kamera di iOS. Masuk memakai akun demo. QR untuk membuka Expo berbeda dari tiket QR penjemputan.
4. Untuk emulator Android Studio gunakan `10.0.2.2` sebagai pengganti IP komputer. Untuk pratinjau di browser komputer gunakan `localhost` pada kedua URL, lalu jalankan `pnpm exec expo start --web --clear`. Kamera dan pemindaian QR perlu diuji juga di perangkat fisik.

<a id="uji-alur"></a>

### D. Uji alur donor dan penerima

Gunakan data uji. Rilis, klaim dan verifikasi mengubah status donasi. Buka web dan HP dengan akun berbeda agar kedua sisi bisa dipantau.

| Tahap | Tindakan dan hasil yang perlu dicek |
|---|---|
| Donor | Masuk sebagai Sabuga. Pilih **Zero-Click Ingesti**, unggah foto, isi waktu paparan dan kondisi AC. Di web, tombol analisis juga merilis batch jika berhasil. Di mobile, periksa pratinjau sebelum konfirmasi. Pilih satu jalur agar tidak membuat dua donasi. |
| Komunitas | Buka radar sebagai simpul warga yang berada dalam jangkauan. Pilih donasi yang masih aktif, ambil misi dan tunjukkan tiket QR kepada donor. Gunakan pemindai donor dan periksa hasil verifikasi. |
| Peternak atau pembudidaya maggot | Gunakan batch uji lain yang sudah beralih ke Tier 2. Masuk sebagai peternak lele atau pembudidaya maggot. Periksa radar, bobot dan kalkulator biomassa. Hanya satu mitra yang mengklaim dan memperoleh tiket. |
| Pengomposan | Gunakan akun pengolah kompos untuk memeriksa batch yang sudah mencapai Tier 3. |
| Auditor dan admin | Periksa ringkasan dampak sebagai auditor. Gunakan simulator admin hanya pada data uji. |

Peralihan tahap mengubah siapa yang dapat melihat atau mengklaim tawaran. Mitra tetap perlu menilai kelayakan bahan. Gunakan [dokumentasi mobile](DOKUMENTASI_APLIKASI_SIRKULA_AI.md) dan [panduan web](DOKUMENTASI_WEB_COMMAND_CENTER.md) untuk detail fitur.

### E. Jika aplikasi belum berjalan

| Gejala | Pemeriksaan |
|---|---|
| Compose tidak menemukan konfigurasi | Pastikan `Test-Path .\docker-compose.yml` menghasilkan `True` dan Docker Desktop sudah aktif. |
| Layanan belum sehat atau akun kosong | Dari folder utama jalankan `docker compose logs --tail 80 backend postgres redis`. Periksa migrasi dan seed sebelum mengubah data. |
| Port 3000 dipakai | Pilih satu server web. Jangan menjalankan frontend Docker dan `npm run dev` pada port yang sama. |
| HP menampilkan Offline | Uji URL daftar aktor dari HP, periksa IP Wi-Fi terbaru dan izin jaringan privat untuk port 4000 serta Metro. Setelah mengubah `mobile/.env`, mulai ulang Expo dengan `--clear`. |
| Expo tidak kompatibel | Cocokkan klien dengan SDK 52 atau gunakan pratinjau web. |
| Analisis foto gagal | Periksa log backend dan konfigurasi penyedia AI. Setelah mengubah `.env` utama jalankan `docker compose up -d backend`. |
| pnpm tidak menemukan proyek | Pastikan `mobile/package.json` dan `mobile/pnpm-lock.yaml` ikut dalam salinan proyek. |

Jika Metro melaporkan `Cannot find module 'babel-preset-expo'` atau `@babel/plugin-transform-react-jsx` setelah instalasi pnpm, gunakan jalur modul lokal berikut dari folder `mobile` untuk sesi PowerShell ini.

```powershell
$preset = Get-ChildItem node_modules/.pnpm -Directory -Filter 'babel-preset-expo@*' | Select-Object -First 1
if ($preset) {
  $env:NODE_PATH = "$($preset.FullName)\node_modules;$PWD\node_modules\.pnpm\node_modules"
  pnpm exec expo start --lan --clear
}
```

Untuk berhenti, tekan **Ctrl+C** di terminal Expo. Dari folder `sirkula-ai`, jalankan `docker compose stop`. Gunakan `docker compose start` untuk menyalakan kembali container yang sama.

## 2. Akun demo

Gunakan `password123` sebagai kata sandi contoh untuk pengujian lokal. Akun berikut berasal dari [data awal proyek](backend/packages/database/src/seed.ts).

| Peran (Role) | Entitas / Nama | Email Akun | Radius / Wilayah |
|---|---|---|---|
| **DONOR** | Sabuga ITB Convention Hall | `catering@sabuga.itb.ac.id` | Coblong, Bandung |
| **DONOR** | Hotel Savoy Homann | `fnb@savoyhomann.com` | Asia Afrika, Bandung |
| **DONOR** | Warteg Bahari Dago | `warteg.dago@gmail.com` | Dago, Bandung |
| **TIER_1_HUB** | DKM Masjid Al-Ukhuwah | `marbot@alukhuwah-bandung.org` | Wastukencana (Balai Kota) |
| **TIER_1_HUB** | Panti Asuhan Al-Fien | `pengurus@pantialfien.org` | Cisitu Indah, Dago |
| **TIER_1_HUB** | Dapur Warga Tamansari | `dapur.tamansari@gmail.com` | Tamansari Bawah |
| **TIER_1_HUB** | Posko Pangan Sukajadi | `posko.sukajadi@gmail.com` | Sukajadi, Bandung |
| **TIER_2_FARMER** | Bio-Larva Maggot BSF | `maggot.cibiru@gmail.com` | Cibiru (500 kg/hari) |
| **TIER_2_FARMER** | Kolam Lele Sangkuriang | `lele.kopo@gmail.com` | Kopo (300 kg/hari) |
| **TIER_2_FARMER** | Peternakan Unggas Rakyat | `unggas.baleendah@gmail.com` | Baleendah (400 kg/hari) |
| **TIER_3_COMPOST** | Bank Sampah Induk Babakan Siliwangi | `banksampah.baksil@bandung.go.id` | Baksil (1000 kg/hari) |
| **ESG_AUDITOR** | Auditor DLH Kota Bandung | `auditor@dlh.bandung.go.id` | DLH Gedung B |
| **SIMULATOR_ADMIN** | Administrator Simulator | `admin@sirkula.ai` | Command Center Bandung |

---

### Video demonstrasi

Dalam paket lomba, buka `Dokumentasi/Sirkula-Tiga-Peran/Demo.mp4` dari folder `Lomba_Padeco`. Video 720p berdurasi 3 menit 30 detik ini memakai data simulasi. Mulai menit 02:10 untuk melihat peralihan dari komunitas ke mitra pengolah. Berkas video berada di luar repositori `sirkula-ai`.

## 3. Arsitektur & Alur Kerja Sistem

```
[DONOR: Foto Makanan]
         │
         ▼
[Vision AI Ingestion (9router/Gemini)] ──► Deteksi Kategori, Porsi, Suhu Awal, & t_base
         │
         ▼
[Dynamic Bio-Thermal Engine (Q10)] ◄── Data Suhu Riil (OpenWeather API)
         │
   Window Safe T1 (Konsumsi Manusia)
         │
    ┌────┴───────────────────────────┐
    │                                │
[Masih Aman: T1]            [Lewat Batas T1: T2]
    │                                │
[Simpul Komunitas/Panti]    [Peternak Maggot/Lele]
    │                                │
    └───────────────┬────────────────┘
                    │ [Lewat Batas T2: T3]
                    ▼
          [Bank Sampah / Kompos]
                    │
                    ▼
     [Klaim & QR Handover Terenkripsi HMAC]
                    │
                    ▼
     [ESG Carbon & Methane Avoided Ledger]
```

### Siklus Status Pangan:
1. `TIER_1_HUMAN_ACTIVE`: Siap diklaim simpul manusia (DKM/Panti).
2. `TIER_1_CLAIMED`: Terkunci transaksi simpul 1; menunggu kurir & scan QR.
3. `TIER_2_ANIMAL_ACTIVE`: Otomatis diturunkan triage worker jika safe window manusia kedaluwarsa.
4. `TIER_2_CLAIMED`: Diklaim peternak maggot/lele.
5. `TIER_3_COMPOST_ACTIVE`: Diturunkan untuk komposting anaerobik terkontrol.
6. `COMPLETED`: Serah terima tuntas, ledger ESG tercatat permanen.

---

## 4. Persistensi Data Donatur & Sinkronisasi Pasca-Logout

Sistem menjamin data donasi yang telah dibuat oleh Donatur tidak akan hilang saat logout dan login kembali:
- **Kueri Kepemilikan Eksplisit PostGIS**: Pada `BatchesService.getNearbyBatches`, kueri database menggabungkan klausa `(b.donor_id = :donorId OR ST_DWithin(...))`. Seluruh batch yang dibuat oleh donatur terkait selalu ditarik kembali ke dashboard donor, tanpa tereliminasi oleh filter jarak spasial radar.
- **Normalisasi ID Server-Client**: Respons ingesti backend (`batch_id`) langsung dipetakan ke ID riil batch di database PostgreSQL, mencegah inkonsistensi ID sintesis lokal.
- **Penggabungan State Aman (Safe Merge)**: Klien web dan mobile menggabungkan batch lokal dengan data sinkronisasi backend, mencegah penimpaan data saat sesi berpindah.

---

## 5. Struktur Repositori

```
sirkula-ai/
├── docker-compose.yml          # Orkestrasi Docker (Postgres, Redis, Backend, Web)
├── README.md                   # Dokumentasi Utama & Quick Start
├── backend/                    # NestJS Monorepo (Turbo + pnpm)
│   ├── apps/backend/           # API Core, WebSocket, BullMQ Workers, AI Vision
│   ├── packages/
│   │   ├── bio-thermal-sdk/    # Kalkulasi Q10 Arrhenius & Konversi ESG
│   │   └── database/           # Migrasi SQL PostGIS & Skrip Seeder
│   └── README.md               # Dokumentasi Backend
├── mobile/                     # Expo React Native App (Android/iOS)
│   ├── src/app/                # File-based routing untuk tiap Role
│   ├── src/components/         # UI Header, Radar, Bottom Tabs
│   ├── src/hooks/              # useSocketSync, useAuthStore
│   └── README.md               # Dokumentasi Mobile
└── web/                        # Web Dashboard Vanilla ES Modules
    ├── src/                    # Views, Store, API client, Socket sync
    ├── server.cjs              # HTTP Server statis Node.js
    └── README.md               # Dokumentasi Web
```

---

## 6. Sinkronisasi Data & WebSocket Terpadu

Web dan Mobile terhubung ke Backend dan Database yang identik:
- Event `batch:created`: Notifikasi instan saat donor mempublikasikan batch makanan baru.
- Event `batch:state_changed`: Transisi status batch otomatis (Q10 timeout / degradasi tier).
- Event `batch:claimed`: Sinkronisasi klaim simpul secara real-time.
- Event `batch:handover_completed`: Konfirmasi serah terima via QR code.

---

CopyRight BY Syauqiass · © 2026 SIRKULA-AI
