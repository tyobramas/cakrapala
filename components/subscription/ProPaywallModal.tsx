"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Check, Crown, Lock, RotateCcw, Sparkles, X } from "lucide-react";
import {
  PRO_FEATURE_META,
  PRO_PLANS,
  isIndonesiaLocale,
  type ProPlanId,
} from "@/lib/subscription/proEntitlement";
import { useProEntitlement } from "./ProEntitlementProvider";
import { triggerLightHaptic } from "@/lib/mobile/nativeBridge";

const COMPARISON_ROWS = [
  {
    module: "Sky Map & Time",
    freeItems: [
      "Live Sky + Gyro AR",
      "88 rasi bintang",
      "Geser waktu ±4 jam (mundur/maju 4 jam)",
    ],
    proItems: [
      "Unlimited Time Machine (lintas tahun/abad)",
      "Upcoming Events jangka panjang",
    ],
  },
  {
    module: "Lokasi",
    freeItems: ["GPS lokal", "Fallback kota jika GPS mati"],
    proItems: [
      "Global Teleport (pilih negara/observatorium mana saja + favorit)",
    ],
  },
  {
    module: "Satelit & Benda Langit",
    freeItems: [
      "8 planet & Bulan",
      "6 satelit utama (ISS, Hubble, Tiangong, dll.)",
    ],
    proItems: [
      "Full 1.000+ Satelit Aktif SGP4",
      "20 Bulan Planet",
      "Komet JPL SBDB & CNEOS Fireballs",
      "Detail Asteroid NEO",
    ],
  },
  {
    module: "Pengamat Serius",
    freeItems: ["Mode standar"],
    proItems: [
      "Night Vision Red Mode (anti silau teleskop)",
      "Telescope / Camera FOV Reticle",
      "HD Offline Pack",
    ],
  },
] as const;

export default function ProPaywallModal() {
  const {
    paywallFeature,
    storePrices,
    closePaywall,
    purchasePlan,
    restorePurchases,
  } = useProEntitlement();

  const [selectedPlan, setSelectedPlan] = useState<ProPlanId>("quarterly");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(
    null,
  );
  const [isIndonesia] = useState(() => isIndonesiaLocale());

  useEffect(() => {
    const onNativeBack = (e: Event) => {
      e.preventDefault();
      closePaywall();
    };
    window.addEventListener("cakrapala:back", onNativeBack);
    return () => window.removeEventListener("cakrapala:back", onNativeBack);
  }, [closePaywall]);

  const featureMeta = paywallFeature ? PRO_FEATURE_META[paywallFeature] : null;

  const monthlyPrice =
    storePrices.monthly ??
    (isIndonesia
      ? PRO_PLANS.monthly.idPriceFallback
      : PRO_PLANS.monthly.globalPriceFallback);
  const quarterlyPrice =
    storePrices.quarterly ??
    (isIndonesia
      ? PRO_PLANS.quarterly.idPriceFallback
      : PRO_PLANS.quarterly.globalPriceFallback);

  const handleSubscribe = async () => {
    if (busy) return;
    void triggerLightHaptic();
    setBusy(true);
    setFeedback(null);
    const res = await purchasePlan(selectedPlan);
    setFeedback({ ok: res.ok, text: res.message });
    setBusy(false);
  };

  const handleRestore = async () => {
    if (busy) return;
    void triggerLightHaptic();
    setBusy(true);
    setFeedback(null);
    const res = await restorePurchases();
    setFeedback({ ok: res.ok, text: res.message });
    setBusy(false);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Upgrade Bumantara Pro"
      className="fixed inset-0 z-[120] flex items-center justify-center bg-[#01030b]/85 p-3 backdrop-blur-xl sm:p-5"
    >
      <div className="relative flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-[#e8c682]/35 bg-gradient-to-b from-[#0a1024] via-[#060b18] to-[#03060f] text-slate-100 shadow-[0_24px_90px_rgba(0,0,0,0.85)]">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-white/[0.08] px-4 py-3.5 sm:px-6 sm:py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-[#e8c682]/45 bg-[#e8c682]/15 text-[#f7e3b7] shadow-[0_0_20px_rgba(232,198,130,0.22)]">
              <Crown className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-[9.5px] font-semibold tracking-[0.22em] text-[#e8c682] uppercase">
                  Bumantara Observatory
                </span>
                <span className="rounded-full border border-[#e8c682]/35 bg-[#e8c682]/15 px-2 py-0.5 font-mono text-[8.5px] font-bold tracking-wider text-[#f8e7c2] uppercase">
                  Pro Pass
                </span>
              </div>
              <h2 className="font-[family-name:var(--font-orbitron)] text-base font-semibold tracking-wide text-white sm:text-lg">
                Upgrade ke Bumantara Pro
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              void triggerLightHaptic();
              closePaywall();
            }}
            aria-label="Tutup paywall"
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-white/15 bg-white/[0.06] text-slate-300 transition-colors hover:bg-white/15 hover:text-white active:scale-90"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-4 overflow-y-auto px-4 py-3.5 sm:px-6 sm:py-4">
          {/* Triggered Feature Callout */}
          {featureMeta && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-[#e8c682]/35 bg-[#e8c682]/[0.08] px-3.5 py-2.5">
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#f3d9a2]" />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[9px] font-semibold tracking-[0.16em] text-[#e8c682] uppercase">
                    Fitur Pro Terkunci · {featureMeta.category}
                  </span>
                </div>
                <p className="text-xs font-semibold text-white">
                  {featureMeta.title}
                </p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-slate-300">
                  {featureMeta.subtitle}
                </p>
              </div>
            </div>
          )}

          {/* Plan Picker (1 Bulan vs 3 Bulan) */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {(["monthly", "quarterly"] as const).map((planId) => {
              const cfg = PRO_PLANS[planId];
              const isSelected = selectedPlan === planId;
              const price = planId === "monthly" ? monthlyPrice : quarterlyPrice;
              const period = isIndonesia
                ? cfg.periodLabelId
                : cfg.periodLabelGlobal;
              return (
                <button
                  key={planId}
                  type="button"
                  onClick={() => {
                    void triggerLightHaptic();
                    setSelectedPlan(planId);
                  }}
                  className={`relative flex cursor-pointer items-center justify-between gap-3 rounded-2xl border p-3.5 text-left transition-all active:scale-[0.99] ${
                    isSelected
                      ? "border-[#e8c682] bg-[#e8c682]/14 shadow-[0_0_24px_rgba(232,198,130,0.18)]"
                      : "border-white/12 bg-white/[0.03] hover:border-white/25 hover:bg-white/[0.05]"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-white">
                        {isIndonesia ? cfg.titleId : cfg.titleGlobal}
                      </span>
                      {cfg.badge && (
                        <span className="rounded-full bg-emerald-400/20 px-2 py-0.5 font-mono text-[9px] font-bold text-emerald-300 uppercase">
                          {cfg.badge}
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex items-baseline gap-1.5">
                      <span className="font-[family-name:var(--font-orbitron)] text-lg font-bold text-[#f7e5be]">
                        {price}
                      </span>
                      <span className="font-mono text-[10px] text-slate-400">
                        {period}
                      </span>
                    </div>
                  </div>
                  <div
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                      isSelected
                        ? "border-[#e8c682] bg-[#e8c682] text-slate-950"
                        : "border-white/25 bg-transparent"
                    }`}
                  >
                    {isSelected && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Gratis vs Pro Comparison Matrix */}
          <div className="overflow-hidden rounded-2xl border border-white/[0.10] bg-[#040814]/80">
            <div className="grid grid-cols-12 border-b border-white/[0.08] bg-white/[0.03] px-3 py-2 font-mono text-[9.5px] font-bold tracking-[0.14em] uppercase">
              <div className="col-span-4 text-slate-300">Modul</div>
              <div className="col-span-4 text-sky-300">Gratis</div>
              <div className="col-span-4 text-[#f5dfb3]">Pro</div>
            </div>
            <div className="divide-y divide-white/[0.06]">
              {COMPARISON_ROWS.map((row) => (
                <div
                  key={row.module}
                  className="grid grid-cols-12 gap-2 px-3 py-2.5 text-[11px]"
                >
                  <div className="col-span-4 font-semibold text-white">
                    {row.module}
                  </div>
                  <ul className="col-span-4 space-y-1 text-slate-300/90">
                    {row.freeItems.map((item) => (
                      <li key={item} className="leading-snug">
                        • {item}
                      </li>
                    ))}
                  </ul>
                  <ul className="col-span-4 space-y-1 font-medium text-[#fae8c3]">
                    {row.proItems.map((item) => (
                      <li key={item} className="leading-snug">
                        • {item}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>

          {feedback && (
            <div
              className={`rounded-xl border px-3 py-2 font-mono text-[10.5px] leading-relaxed ${
                feedback.ok
                  ? "border-emerald-400/40 bg-emerald-500/12 text-emerald-200"
                  : "border-amber-400/40 bg-amber-500/12 text-amber-100"
              }`}
            >
              {feedback.text}
            </div>
          )}
        </div>

        {/* Footer CTA */}
        <div className="flex flex-col gap-2 border-t border-white/[0.08] bg-[#040712]/90 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-start">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleRestore()}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.05] px-3 font-mono text-[10px] font-medium text-slate-200 transition-colors hover:bg-white/10 active:scale-95 disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Restore Purchases</span>
            </button>
            <span className="font-mono text-[9.5px] text-slate-400">
              <span className="hidden sm:inline">Dikelola Google Play · </span>
              <Link href="/privacy" onClick={closePaywall} className="underline hover:text-slate-200">
                Privacy
              </Link>{" "}
              ·{" "}
              <Link href="/terms" onClick={closePaywall} className="underline hover:text-slate-200">
                Terms
              </Link>
            </span>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSubscribe()}
            className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-xl border border-[#f5dfb3]/70 bg-gradient-to-r from-[#d7b068] via-[#f0d49b] to-[#d7b068] px-5 font-mono text-[11px] font-bold tracking-[0.12em] text-slate-950 uppercase shadow-[0_0_24px_rgba(232,198,130,0.35)] transition-all hover:brightness-110 active:scale-95 disabled:opacity-60"
          >
            <Sparkles className="h-4 w-4" />
            <span>
              {busy
                ? "Memproses…"
                : selectedPlan === "quarterly"
                  ? `Aktifkan Pro 3 Bulan · ${quarterlyPrice}`
                  : `Aktifkan Pro 1 Bulan · ${monthlyPrice}`}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
