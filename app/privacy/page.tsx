import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";

export const dynamic = "force-static";

export const metadata: Metadata = {
  title: "Privacy Policy — Bumantara & Cakrapala | BramKoes Digital Studio",
  description:
    "Kebijakan Privasi resmi aplikasi mobile Bumantara (com.cakrapala.observatory) dan platform web Cakrapala oleh BramKoes Digital Studio.",
};

export default function PrivacyPolicyPage() {
  return (
    <main className="min-h-screen bg-[#02050d] text-slate-100 antialiased selection:bg-sky-500/30">
      <div className="mx-auto max-w-3xl px-5 py-10 sm:px-8 sm:py-14">
        <div className="mb-8 flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-5">
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.04] px-3.5 py-1.5 font-mono text-[11px] font-medium text-slate-200 transition-colors hover:bg-white/10"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Kembali ke Aplikasi</span>
          </Link>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/25 bg-emerald-500/10 px-3 py-1 font-mono text-[10px] tracking-wider text-emerald-300 uppercase">
            <ShieldCheck className="h-3.5 w-3.5" />
            Terakhir diperbarui: 15 Desember 2026
          </span>
        </div>

        <header className="mb-8">
          <p className="font-mono text-[11px] font-semibold tracking-[0.2em] text-sky-400 uppercase">
            BramKoes Digital Studio
          </p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-white sm:text-3xl">
            Privacy Policy / Kebijakan Privasi
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-slate-300">
            Kebijakan Privasi ini berlaku untuk aplikasi mobile{" "}
            <strong className="text-white">Bumantara</strong> (ID Paket:{" "}
            <code className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-xs text-sky-300">
              com.cakrapala.observatory
            </code>
            ) serta platform web{" "}
            <strong className="text-white">Cakrapala Observatory</strong>{" "}
            (<span className="font-mono text-xs text-slate-200">cakrapala.vercel.app</span>) yang
            dikembangkan dan dikelola oleh{" "}
            <strong className="text-white">BramKoes Digital Studio</strong>.
          </p>
        </header>

        <div className="space-y-7 text-sm leading-relaxed text-slate-300">
          <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
            <h2 className="text-base font-semibold text-white">
              1. Data Lokasi (GPS / Coarse &amp; Fine Location)
            </h2>
            <p className="mt-2">
              Aplikasi meminta izin akses lokasi (
              <code className="font-mono text-xs text-slate-200">
                ACCESS_COARSE_LOCATION
              </code>{" "}
              dan{" "}
              <code className="font-mono text-xs text-slate-200">
                ACCESS_FINE_LOCATION
              </code>
              ) semata-mata untuk menghitung posisi benda langit secara akurat di fitur Sky Map AR,
              memprediksi lintasan satelit (seperti ISS dan Starlink) di atas cakrawala Anda, serta
              menampilkan kondisi cuaca dan fase astronomi lokal.
            </p>
            <p className="mt-2 text-slate-400">
              Koordinat GPS Anda diproses langsung secara lokal di perangkat. Kami{" "}
              <strong className="text-slate-200">tidak menjual, menyewakan, atau melacak</strong>{" "}
              riwayat lokasi Anda di server iklan mana pun. Pengguna dapat mengganti koordinat secara
              manual atau mencabut izin lokasi kapan saja melalui pengaturan perangkat.
            </p>
          </section>

          <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
            <h2 className="text-base font-semibold text-white">
              2. Sensor Perangkat (Gyroscope, Accelerometer &amp; Magnetometer)
            </h2>
            <p className="mt-2">
              Fitur Sky Map AR memanfaatkan sensor orientasi perangkat dengan izin{" "}
              <code className="font-mono text-xs text-slate-200">
                HIGH_SAMPLING_RATE_SENSORS
              </code>{" "}
              untuk membaca arah pandang kompas dan kemiringan layar secara real-time. Seluruh data
              sensor hanya dibaca di memori perangkat selama sesi AR aktif dan tidak pernah dikirim
              atau disimpan di server eksternal.
            </p>
          </section>

          <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
            <h2 className="text-base font-semibold text-white">
              3. Pembelian Dalam Aplikasi (Google Play Billing &amp; RevenueCat)
            </h2>
            <p className="mt-2">
              Langganan fitur <strong className="text-white">Bumantara Pro</strong> diproses
              sepenuhnya melalui sistem pembayaran resmi{" "}
              <strong className="text-white">Google Play Billing</strong> (dan Apple App Store untuk
              perangkat iOS). Kami menggunakan SDK{" "}
              <strong className="text-white">RevenueCat</strong> untuk memverifikasi status
              langganan aktif, masa berlaku, serta pemulihan pembelian (<em>Restore Purchases</em>).
            </p>
            <p className="mt-2 text-slate-400">
              Data yang diproses hanya berupa token tanda terima anonim dan status hak akses (
              <code className="font-mono text-xs text-slate-200">pro</code> entitlement). Informasi
              kartu kredit, rekening bank, atau detail pembayaran pribadi Anda dikelola sepenuhnya
              oleh Google Play / Apple sesuai kebijakan privasi masing-masing platform dan tidak
              pernah diakses oleh BramKoes Digital Studio.
            </p>
          </section>

          <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
            <h2 className="text-base font-semibold text-white">
              4. Penyimpanan Lokal, Cache Offline &amp; Sumber Data Ilmiah
            </h2>
            <p className="mt-2">
              Preferensi aplikasi (seperti preset kualitas rendering 8K, lokasi favorit, serta paket
              data offline) disimpan secara lokal di penyimpanan perangkat Anda. Anda dapat
              menghapus seluruh cache dan preferensi lokal kapan saja melalui menu{" "}
              <strong className="text-slate-200">Settings &rarr; Reset App Cache</strong> atau dengan
              menghapus instalasi aplikasi.
            </p>
            <p className="mt-2 text-slate-400">
              Untuk menampilkan data orbit satelit, citra bumi, dan telemetri antariksa, aplikasi
              mengambil data publik dari sumber ilmiah resmi termasuk NASA, NOAA, CelesTrak, NASA
              JPL, Spaceflight News API, dan Open-Meteo.
            </p>
          </section>

          <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
            <h2 className="text-base font-semibold text-white">
              5. Tanpa Iklan &amp; Keamanan Anak
            </h2>
            <p className="mt-2">
              Bumantara dan Cakrapala tidak menayangkan iklan pihak ketiga, tidak menggunakan SDK
              pelacakan periklanan, dan aman digunakan sebagai media edukasi astronomi untuk semua
              kalangan usia.
            </p>
          </section>

          <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
            <h2 className="text-base font-semibold text-white">
              6. Penghapusan Data &amp; Kontak Pengembang
            </h2>
            <p className="mt-2">
              Jika Anda memiliki pertanyaan terkait Kebijakan Privasi ini, ingin mengajukan
              penghapusan data transaksi anonim, atau membutuhkan dukungan pelanggan, silakan
              hubungi kami:
            </p>
            <ul className="mt-3 space-y-1 font-mono text-xs text-slate-200">
              <li>Pengembang: BramKoes Digital Studio (Bramastyo Kusumo)</li>
              <li>
                Email Dukungan:{" "}
                <a
                  href="mailto:bramastyokusumo@gmail.com"
                  className="text-sky-400 underline underline-offset-4 hover:text-sky-300"
                >
                  bramastyokusumo@gmail.com
                </a>
              </li>
              <li>Aplikasi: Bumantara (com.cakrapala.observatory)</li>
            </ul>
          </section>
        </div>

        <footer className="mt-10 flex flex-wrap items-center justify-between gap-4 border-t border-white/10 pt-6 font-mono text-[11px] text-slate-400">
          <span>&copy; 2026 BramKoes Digital Studio</span>
          <div className="flex items-center gap-4">
            <Link href="/terms" className="text-sky-400 hover:text-sky-300">
              Terms of Service
            </Link>
            <Link href="/" className="hover:text-slate-200">
              Home
            </Link>
          </div>
        </footer>
      </div>
    </main>
  );
}
