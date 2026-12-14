# Dokumentasi Sumber Data Cakrapala / Bumantara (`datasource.md`)

Dokumen ini mencatat seluruh sumber data resmi, API eksternal, engine komputasi ilmiah, aset citra satelit/planet, dan katalog offline yang digunakan di aplikasi web **Cakrapala** dan aplikasi mobile **Bumantara**. Seluruh integrasi berbasis data nyata (*real-time upstream feeds* dan katalog terverifikasi dengan fallback snapshot lokal bila upstream tidak dapat dijangkau).

---

## 1. Citra Satelit Bumi & Tekstur Planet

| Komponen | Sumber / Provider | Endpoint / File Lokal | Keterangan Teknis |
|---|---|---|---|
| **NASA EOSDIS GIBS WMTS** | NASA Earth Observing System Data and Information System | `https://gibs.earthdata.nasa.gov/wmts/epsg4326/best/{layer}/default/{time}/{tileMatrixSet}/{z}/{row}/{col}.{ext}` (`WMTSCapabilities.xml`) | Tile citra satelit harian (`MODIS`, `VIIRS`, `Blue Marble`) untuk modul OSINT & overlay citra satelit bumi (`lib/osint/imagery/provider.ts`, `lib/osint/imagery/catalog.ts`, `app/osint/sumber/page.tsx`). |
| **ESRI World Imagery & Boundaries** | Esri ArcGIS Online REST Services | `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}` & `https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}` | Tile citra satelit Bumi resolusi tinggi (*High-Definition Zoom*) pada modul satelit 3D & globe HD (`lib/earth/hdEarthTiles.ts`, `lib/osint/imagery/provider.ts`). |
| **Tekstur Planet & Matahari** | NASA Visible Earth (Blue Marble / Black Marble VIIRS), Solar System Scope, Three.js Planetary Textures, NASA SDO AIA | `public/textures/planets/` (diambil lewat `scripts/download-planet-textures.mjs` & `scripts/generate-planet-textures.mjs`) | Tekstur permukaan Bumi siang/malam (`earth_atmos_2048.jpg`, dll.), Matahari (`sun.jpg`), Bulan (`moon_1024.jpg`), serta planet Merkurius–Neptunus dan cincin Saturnus. |
| **Tekstur Bulan Planet Lain** | NASA JPL / Cassini / Voyager / MRO via Wikimedia Commons | `public/textures/moons/` (diambil lewat `scripts/generate-moon-textures.mjs`) | Tekstur 14+ satelit alami (Moon, Phobos, Deimos, Io, Europa, Ganymede, Callisto, Titan, Enceladus, Mimas, Iapetus, Miranda, Titania, Triton). |
| **Latar Galaksi Bima Sakti** | ESO / Serge Brunier Milky Way Panorama | `public/textures/milkyway_*.webp` | Panorama langit Bima Sakti untuk latar 3D/VR/mobile sky-dome. |

---

## 2. Astronomi, Ephemeris, Benda Langit & Katalog Bintang

| Komponen | Sumber / Standar | Endpoint / File Lokal | Keterangan Teknis |
|---|---|---|---|
| **Ephemeris Planet & Bulan Utama** | `astronomy-engine` (VSOP87 & ELP2000) | Perhitungan deterministik lokal (`lib/astronomy/`) | Menghitung posisi heliosentrik/toposentrik Matahari, Bulan, 8 planet utama, sumbu rotasi (`RotationAxis`), serta 4 bulan Galilean Jupiter (`Astronomy.JupiterMoons`) secara real-time dan offline-capable. |
| **Satelit Alami (20 Bulan Tata Surya)** | NASA/JPL Horizons API & IAU WGCCRE J2000 Elements | `https://ssd.jpl.nasa.gov/api/horizons.api` via `app/api/moons/route.ts` + katalog fallback J2000 `lib/astronomy/planetaryMoonCatalog.ts` (`lib/astronomy/planetaryMoons.ts`) | Mengambil state vector / elemen Keplerian akurat untuk bulan Mars, Jupiter, Saturnus, Uranus, dan Neptunus. |
| **Komet** | NASA/JPL Small-Body Database (SBDB) & Horizons API | `https://ssd-api.jpl.nasa.gov/sbdb_query.api` & `https://ssd.jpl.nasa.gov/api/horizons.api` via `app/api/comets/route.ts` (`lib/astronomy/cometCatalogClient.ts`) + snapshot `public/data/jpl-comet-elements.json` | Elemen orbital komet aktif & periodik (C/2023 A3, 1P/Halley, dll.) beserta parameter koma/ekor. |
| **Asteroid Near-Earth Objects (NEO)** | NASA NeoWs (Near Earth Object Web Service) & JPL SBDB Lookup | `https://api.nasa.gov/neo/rest/v1` via `app/api/asteroids/route.ts` (`NASA_API_KEY` / fallback `DEMO_KEY`) & tautan `https://ssd.jpl.nasa.gov/tools/sbdb_lookup.html` (`lib/asteroid/asteroidMath.ts`) | Daftar pendekatan jarak dekat NEO, diameter estimasi, kecepatan relatif, status Potentially Hazardous Asteroid (PHA), dan orbit Keplerian. |
| **Fireballs & Bolides** | NASA/JPL CNEOS Fireball Data API | `https://ssd-api.jpl.nasa.gov/fireball.api?limit=50&req-loc=true&sort=-date` via `app/api/meteors/fireballs/route.ts` (`lib/astronomy/cneosFireballs.ts`, `lib/astronomy/cneosFireballClient.ts`) | Catatan historis/terkini bolide & ledakan meteor di atmosfer lengkap dengan koordinat lintang/bujur, ketinggian, kecepatan, dan energi total. |
| **Hujan Meteor (Meteor Showers)** | IAU Meteor Data Center / IMO (*International Meteor Organization*) | `lib/astronomy/topocentricMeteors.ts` | Posisi radian, ZHR (*Zenithal Hourly Rate*), kecepatan masuk atmosfer, dan jendela puncak hujan meteor tahunan pada koordinat toposentrik pengamat. |
| **Katalog Bintang & Rasi Bintang** | Yale Bright Star Catalog (BSC5 — CDS VizieR `V/50`) & IAU 88/89 Constellations (`d3-celestial`) | `public/data/stars-bsc5.json`, `public/data/constellations.json`, `public/data/constellation-lines.json` (dibangkitkan via `scripts/generate-star-catalog.mjs` & `scripts/generate-constellation-anchors.mjs` dari `cdsarc.cds.unistra.fr` & `tapvizier.cds.unistra.fr`) | 2.887+ bintang tampak mata telanjang (magnitudo, kelas spektral, RA/Dec J2000) beserta garis dan jangkar batas rasi bintang IAU untuk Sky Map 2D/3D/VR. |
| **Galeri Media NASA** | NASA Image and Video Library API | `https://images-api.nasa.gov/search` via `app/api/nasa/image/route.ts` (`lib/astronomy/nasaMediaResolver.ts`) | Pengambilan citra resmi NASA beresolusi tinggi berdasarkan `nasa_id` atau kata kunci objek astronomi. |

---

## 3. Pelacakan Satelit & Propagasi Orbit (`SGP4 / SDP4`)

| Komponen | Sumber / Provider | Endpoint / File Lokal | Keterangan Teknis |
|---|---|---|---|
| **Elemen Orbital Satelit (GP / TLE)** | CelesTrak (NORAD Two-Line Element / GP JSON) | `https://celestrak.org/NORAD/elements/gp.php?GROUP=active&FORMAT=JSON` & `?CATNR={noradId}&FORMAT=TLE` via `app/api/satellites/catalog/route.ts` dan `app/api/iss/route.ts` (`lib/satellites/celestrakCatalog.ts`) + snapshot `public/data/active-satellites-1000.json` & `public/data/satellites/active_catalog_fallback.json` | Data GP/TLE satelit aktif untuk propagasi posisi real-time memakai `satellite.js` (model SGP4/SDP4 WGS-84). |
| **Metadata Katalog Satelit (SATCAT)** | CelesTrak SATCAT | `https://celestrak.org/satcat/records.php?GROUP=active&FORMAT=JSON`, `https://celestrak.org/pub/satcat.json`, `https://celestrak.org/pub/satcat.csv` (`lib/satellites/satcatParser.ts`, `lib/satellites/catalogStorage.ts`) | Informasi pemilik/negara peluncur, status operasional, inklinasi, apogee/perigee, periode orbit, dan RCS. |
| **Telemetri Real-Time ISS** | WhereTheISS.at API | `https://api.wheretheiss.at/v1/satellites/25544` (`lib/iss/issService.ts`) | Lintang, bujur, ketinggian, kecepatan, serta status visibilitas matahari ISS (NORAD ID `25544`). |
| **Atribusi & Media Wahana Antariksa** | NASA, HubbleSite, CMSE, NOAA NESDIS, NASA Terra, Starlink | `lib/satellites/satelliteMedia.ts` | Referensi resmi dan ilustrasi realistis wahana antariksa (ISS, Hubble, Tiangong, NOAA-20, Terra, Starlink, SmallSat). |

---

## 4. Layer OSINT & Pemantauan Bumi (`/osint` via `app/api/osint/[layer]/route.ts`)

| Layer | Sumber / Provider | Endpoint Upstream | Keterangan |
|---|---|---|---|
| **Titik Panas / Kebakaran (`fire`)** | NASA FIRMS (*Fire Information for Resource Management System*) | `https://firms.modaps.eosdis.nasa.gov/api/area/csv/{MAP_KEY}/{SOURCE}/{W,S,E,N}/{DAY_RANGE}` (`lib/osint/layers/fire/index.ts`) | Deteksi anomali termal & hotspot MODIS/VIIRS global (memerlukan `NASA_FIRMS_MAP_KEY`). |
| **Badai & Bencana Aktif (`storm`)** | NASA EONET v3, NOAA NHC, GDACS | `https://eonet.gsfc.nasa.gov/api/v3/events?category=severeStorms&status=open&limit=20`, `https://www.nhc.noaa.gov/CurrentStorms.json`, `https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH` (`lib/osint/layers/storm/`) | Siklon tropis aktif, badai berat, dan peringatan dini multi-bencana global. |
| **Gempa Bumi (`quake`)** | USGS Earthquake Hazards Program & BMKG Indonesia TEWS | `https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson` & `https://data.bmkg.go.id/DataMKG/TEWS/gempaterkini.json` (`lib/osint/layers/quake.ts`) | Kejadian gempa global 24 jam (USGS) digabung dengan data gempa terkini Indonesia (BMKG). |
| **Lalu Lintas Udara (`air`)** | ADSB.lol & OpenSky Network | `https://api.adsb.lol/v2/lat/{lat}/lon/{lon}/dist/{nm}` & `https://opensky-network.org/api/states/all` (`lib/osint/layers/air/index.ts`) | Posisi transponder ADS-B pesawat terbang real-time di dalam bounding box / radius tertentu. |
| **Lalu Lintas Maritim (`sea`)** | Digitraffic Finlandia (AIS) | `https://meri.digitraffic.fi/api/ais/v1/locations` & `/vessels` (`lib/osint/layers/sea/sources/digitraffic.ts`) | Data posisi kapal AIS dan metadata kapal maritim terbuka. |
| **Kamera Publik / CCTV (`eyes`)** | Windy Webcams API v3 & Portal ATCS/Smart City Resmi | `https://api.windy.com/webcams/api/v3/webcams`, Jakarta Smart City (`smartcity.jakarta.go.id`), Bandung (`pelindung.bandung.go.id`, `atcs-dishub.bandung.go.id`), Surabaya (`sits.surabaya.go.id`), Semarang (`dishub.semarangkota.go.id`), Yogyakarta (`mam.jogjaprov.go.id`), Denpasar (`atcs.denpasarkota.go.id`), TfL London JamCams, WSDOT (`lib/osint/layers/eyes/`) | Kamera cuaca global (Windy, memerlukan `WINDY_WEBCAMS_API_KEY`) dan tautan portal CCTV resmi perkotaan. |

---

## 5. Geolokasi, Telemetri Kunjungan & Konfigurasi AI

| Komponen | Sumber / Layanan | Endpoint / Lokasi Kode | Keterangan |
|---|---|---|---|
| **IP Geolocation Server-Side** | Vercel Edge Geo Headers | `x-vercel-ip-latitude`, `x-vercel-ip-longitude`, `x-vercel-ip-city`, `x-vercel-ip-country` (`app/api/geocode/ip/route.ts`) | Perkiraan koordinat pengamat awal tanpa panggilan eksternal pihak ketiga. |
| **Reverse Geocoding** | BigDataCloud & OpenStreetMap Nominatim | `https://api.bigdatacloud.net/data/reverse-geocode-client` & `https://nominatim.openstreetmap.org/reverse` (`app/api/geocode/reverse/route.ts`) | Konversi koordinat GPS / klik globe ke nama kota, wilayah, dan negara. |
| **Pelacakan Statistik `/stats`** | IPQuery, IPWhois & Firebase Firestore | `https://api.ipquery.io/?format=json`, `https://ipwhois.app/json/`, koleksi Firestore `visitor_logs` (`src/services/visitorTracker.ts`) | Pencatatan telemetri kunjungan aplikasi web dan mobile untuk dasbor internal `/stats`. |
| **AI Co-Pilot Endpoint (Sedang Di-hide di UI)** | OpenAI-compatible Router (`NARA_ROUTER_BASE_URL`) | `app/api/ai/chat/route.ts` (dikendalikan flag UI `AI_COPILOT_ENABLED` di `lib/ai/featureFlags.ts`) | Endpoint AI astrologi/astrofisika tetap tersedia di backend; seluruh tombol akses UI disembunyikan sementara via `AI_COPILOT_ENABLED = false`. |
