# Bunga Lili Pixel Art (Golden Hour)

Animasi web full-layar **bunga lili pixel art** bernuansa *golden hour* (seperti cahaya senja pada dinding), dimulai dari layar kosong lalu tumbuh berurutan dari tangkai melengkung hingga bunga mekar penuh dan bergoyang lembut.

## Fitur
- **Mulai dari Layar Kosong:** Saat dibuka hanya terlihat dinding hangat terkena berkas cahaya senja.
- **Animasi Berurutan (Tangkai Dulu, Baru Bunga):** Saat layar diklik, tangkai dan daun melengkung dari sisi kiri bawah tumbuh hingga selesai terlebih dahulu, baru kemudian kuncup hijau dan bunga-bunga lili besar mekar memenuhi layar.
- **Efek Bunga Bergoyang & Ringan:** Bunga bergoyang lembut tertiup angin (dan bergetar saat diklik) dengan teknik *sprite caching* + `Uint32Array` sehingga sangat ringan di HP.

## Cara Menjalankan Lokal
```bash
cd "my project/bunga-lili"
python3 -m http.server 8080
```
Lalu buka `http://localhost:8080` di browser HP.
