import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, FileText } from "lucide-react";

export const dynamic = "force-static";

export const metadata: Metadata = {
  title: "Terms of Service — Bumantara & Cakrapala | BramKoes Digital Studio",
  description:
    "Syarat dan Ketentuan layanan serta langganan Bumantara Pro (com.cakrapala.observatory) oleh BramKoes Digital Studio.",
};

export default function TermsOfServicePage() {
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
          <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-400/25 bg-sky-500/10 px-3 py-1 font-mono text-[10px] tracking-wider text-sky-300 uppercase">
            <FileText className="h-3.5 w-3.5" />
            Berlaku sejak: 15 Desember 2026
          </span>
        </div>

        <header className="mb-8">
          <p className="font-mono text-[11px] font-semibold tracking-[0.2em] text-sky-400 uppercase">
            BramKoes Digital Studio
          </p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-white sm:text-3xl">
            Terms of Service / Syarat &amp; Ketentuan
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-slate-300">
            Dengan mengunduh, mengakses, atau menggunakan aplikasi mobile{" "}
            <strong className="text-white">Bumantara</strong> (
            <code className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-xs text-sky-300">
              com.cakrapala.observatory
            </code>
            ) maupun situs <strong className="text-white">Cakrapala Observatory</strong>, Anda
            menyetujui Syarat &amp; Ketentuan berikut yang dikelola oleh{" "}
            <strong className="text-white">BramKoes Digital Studio</strong>.
          </p>
        </header>

        <div className="space-y-7 text-sm leading-relaxed text-slate-300">
          <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
            <h2 className="text-base font-semibold text-white">1. Layanan Gratis &amp; Bumantara Pro</h2>
            <p className="mt-2">
              Bumantara menyediakan fitur pengamatan astronomi dasar secara gratis (
              <em>Free Version</em>). Fitur lanjutan seperti{" "}
              <strong className="text-slate-200">
                Sky Map Time Travel, Custom Location Pinpoint, 8K Ultra HD Texture Rendering, Full
                Satellite Tracking, Deep Space Objects, Weather Layer Overlays, dan Offline Caching
              </strong>{" "}
              tersedia melalui langganan berbayar <strong className="text-white">Bumantara Pro</strong>.
            </p>
          </section>

          <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
            <h2 className="text-base font-semibold text-white">
              2. Langganan, Perpanjangan Otomatis &amp; Pembatalan
            </h2>
            <ul className="mt-2 list-disc space-y-2 pl-5">
              <li>
                Pembayaran langganan ditagihkan ke akun Google Play (atau Apple ID) Anda saat
                konfirmasi pembelian.
              </li>
              <li>
                Langganan diperpanjang secara otomatis sesuai siklus paket (1 Bulan atau 3 Bulan)
                kecuali perpanjangan otomatis dinonaktifkan minimal 24 jam sebelum periode berjalan
                berakhir.
              </li>
              <li>
                Anda dapat mengelola, mengganti paket, atau membatalkan langganan kapan saja melalui
                menu <strong className="text-slate-200">Payments &amp; subscriptions</strong> di
                Google Play Store.
              </li>
              <li>
                Kebijakan pengembalian dana (<em>refund</em>) mengikuti ketentuan resmi Google Play
                Store / Apple App Store.
              </li>
            </ul>
          </section>

          <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
            <h2 className="text-base font-semibold text-white">
              3. Penggunaan Data Ilmiah &amp; Batasan Tanggung Jawab
            </h2>
            <p className="mt-2">
              Data orbit satelit, posisi planet, cuaca ruang angkasa, dan proyeksi astronomi
              ditujukan untuk keperluan edukasi, pengamatan langit amatir, dan informasi umum.
              BramKoes Digital Studio tidak bertanggung jawab atas kebergantungan pada aplikasi ini
              untuk navigasi penerbangan, pelayaran, atau keperluan keselamatan kritis lainnya.
            </p>
          </section>

          <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
            <h2 className="text-base font-semibold text-white">4. Kontak &amp; Dukungan</h2>
            <p className="mt-2">
              Untuk bantuan langganan atau pertanyaan hukum, hubungi pengembang melalui email{" "}
              <a
                href="mailto:bramastyokusumo@gmail.com"
                className="font-mono text-xs text-sky-400 underline underline-offset-4 hover:text-sky-300"
              >
                bramastyokusumo@gmail.com
              </a>
              .
            </p>
          </section>
        </div>

        <footer className="mt-10 flex flex-wrap items-center justify-between gap-4 border-t border-white/10 pt-6 font-mono text-[11px] text-slate-400">
          <span>&copy; 2026 BramKoes Digital Studio</span>
          <div className="flex items-center gap-4">
            <Link href="/privacy" className="text-sky-400 hover:text-sky-300">
              Privacy Policy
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
