# SIRKULA-AI: Web Application Dashboard

Aplikasi web mobile-first berbasis Modern Vanilla ES Modules, terintegrasi penuh dengan backend NestJS, basis data PostgreSQL + PostGIS, dan WebSocket Gateway.

---

## 1. Tech Stack

- **Frontend Engine**: Vanilla ES Modules (Tanpa bundler rumit, eksekusi native di browser)
- **Pemetaan Geospasial**: Leaflet JS + OpenStreetMap Tile Layer
- **Komunikasi Real-Time**: Socket.io Client v4
- **State Management**: Reactive Central Store (`src/store.js`) dengan sesi JWT & Safe Merge
- **Server Penayangan**: Node.js HTTP Server (`server.cjs`)
- **Desain & Aset**: Mobile-first CSS kustom + Brand Logo Resmi Sirkula

---

## 2. Struktur Proyek Web

```
web/
├── assets/                 # Logo, favicon, dan ikon grafis aplikasi
├── src/
│   ├── api.js              # HTTP client terhubung ke Backend NestJS (/api/v1)
│   ├── socket.js           # Client WebSocket untuk sinkronisasi event real-time
│   ├── store.js            # Central state management & autentikasi JWT
│   ├── views.js            # Renderer antarmuka berbasis peran (Donor, Hub, dsb.)
│   ├── styles.css          # Desain sistem & style token tema
│   └── app.js              # Entrypoint inisialisasi aplikasi
├── scripts/
│   ├── check.js            # Skrip validasi sintaks JavaScript & rute aset
│   └── smoke.mjs           # Smoke test penayangan HTTP server
├── index.html              # Shell HTML utama
├── server.cjs              # HTTP Server statis Node.js (Port 3000)
├── Dockerfile              # Container image frontend
└── package.json
```

---

## 3. Sinkronisasi Data dengan Aplikasi Mobile & Persistensi Donatur

Aplikasi web tidak lagi menggunakan data tiruan lokal (*mock*). Seluruh transaksi, autentikasi, dan status batch tersinkronisasi 1:1 dengan aplikasi mobile:
- **Autentikasi Terpusat**: Login memvalidasi kredensial langsung ke backend `POST /api/v1/auth/login` menggunakan token JWT.
- **Persistensi Donasi Pasca Logout**: Saat donatur membuat batch melalui Vision Ingestion, `createBatch` langsung mengikat `batch_id` PostgreSQL. Ketika donatur logout dan login kembali, `syncBackendData` memuat seluruh batch milik donatur melalui kueri kepemilikan backend dan melakukan penggabungan data aman (*safe merge*).
- **Katalog Batch Terpadu**: Menampilkan data batch aktif yang sama dengan yang dipublikasikan dari aplikasi mobile.
- **Transisi Status Real-Time**: Menerima event WebSocket `batch:created`, `batch:claimed`, dan `batch:state_changed` secara simultan dengan perangkat mobile.

---

## 4. Kredensial Masuk Web

Berikut beberapa akun demo dengan kata sandi contoh `password123`. Lihat [13 akun lengkap](../README.md#2-akun-demo) untuk peran lainnya.

| Peran | Akun Email | Nama Entitas |
|---|---|---|
| **DONOR** | `catering@sabuga.itb.ac.id` | Sabuga ITB |
| **DONOR** | `fnb@savoyhomann.com` | Hotel Savoy Homann |
| **DONOR** | `warteg.dago@gmail.com` | Warteg Bahari Dago |
| **TIER_1_HUB** | `marbot@alukhuwah-bandung.org` | DKM Masjid Al-Ukhuwah |
| **TIER_1_HUB** | `pengurus@pantialfien.org` | Panti Asuhan Al-Fien |
| **TIER_2_FARMER** | `maggot.cibiru@gmail.com` | Bio-Larva Maggot BSF |
| **TIER_3_COMPOST** | `banksampah.baksil@bandung.go.id` | Bank Sampah Baksil |
| **ESG_AUDITOR** | `auditor@dlh.bandung.go.id` | Auditor DLH Kota Bandung |
| **SIMULATOR_ADMIN** | `admin@sirkula.ai` | Admin Simulasi SIRKULA-AI |

---

## 5. Menjalankan Aplikasi Web

Mulai dari folder `sirkula-ai` yang berisi `docker-compose.yml`. Pilih satu cara menjalankan frontend agar port 3000 tidak dipakai dua server. Lihat [panduan utama](../README.md) untuk konfigurasi AI, mobile dan skenario pengujian.

### Opsi A — Docker untuk demo

```powershell
if (!(Test-Path .env)) { Copy-Item .env.example .env }
docker compose up -d --build
docker compose ps
```

Tunggu keempat layanan sehat. Buka [website](http://localhost:3000) dan [daftar akun backend](http://localhost:4000/api/v1/auth/actors). Klik **Masuk** dan coba akun donor Sabuga.

### Opsi B — Frontend lokal dengan Node.js 20 atau lebih baru

Backend, PostgreSQL dan Redis tetap berjalan di Docker. Jika sebelumnya memakai opsi A, hentikan frontend Docker dengan `docker compose stop frontend`.

```powershell
docker compose up -d --build backend
cd web
npm ci
npm run dev
```

Buka [website lokal](http://localhost:3000). Secara bawaan web memakai hostname yang sama dengan port 4000 untuk backend. Jika perlu, atur `API_BASE_URL` di `web/.env` lalu muat ulang halaman. Gunakan alamat dasar tanpa `/api/v1`. Tekan **Ctrl+C** untuk menghentikan server Node.js.

### Pengujian web

Buka terminal di folder `sirkula-ai/web` dan jalankan kedua skrip berikut.

```powershell
npm run check
npm run smoke
```

Skrip pertama memeriksa sintaks dan aturan aplikasi. Skrip kedua membuka server sementara dan memeriksa rute serta aset. Untuk menguji koneksi dengan backend, ikuti [skenario lintas peran](../README.md#uji-alur).

---

CopyRight BY Syauqiass · © 2026 SIRKULA-AI
