"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  PRO_PLANS,
  TESTER_REDEEM_ENABLED,
  detectMobilePaywallEnforced,
  readStoredTesterPro,
  validateTesterRedeemCode,
  writeStoredTesterPro,
  type ProFeatureKey,
  type ProPlanId,
} from "@/lib/subscription/proEntitlement";
import ProPaywallModal from "./ProPaywallModal";

export type EntitlementSource =
  | "web_free"
  | "store_subscription"
  | "tester_redeem"
  | "free";

interface NativePurchasesEntitlement {
  isActive?: boolean;
  productIdentifier?: string;
}

interface NativePurchasesPackage {
  identifier?: string;
  product?: {
    identifier?: string;
    priceString?: string;
  };
}

interface NativePurchasesOffering {
  availablePackages?: NativePurchasesPackage[];
}

interface NativePurchasesCustomerInfo {
  entitlements?: {
    active?: Record<string, NativePurchasesEntitlement>;
  };
}

interface NativePurchasesPlugin {
  getCustomerInfo?: () => Promise<{ customerInfo?: NativePurchasesCustomerInfo }>;
  getOfferings?: () => Promise<{
    current?: NativePurchasesOffering;
  }>;
  purchasePackage?: (options: {
    aPackage: NativePurchasesPackage;
  }) => Promise<{ customerInfo?: NativePurchasesCustomerInfo }>;
  restorePurchases?: () => Promise<{ customerInfo?: NativePurchasesCustomerInfo }>;
}

interface StorePricesState {
  monthly?: string;
  quarterly?: string;
}

interface ProEntitlementContextValue {
  isEnforced: boolean;
  isPro: boolean;
  isMobileGated: boolean;
  entitlementSource: EntitlementSource;
  activePlan: ProPlanId | null;
  storePrices: StorePricesState;
  paywallOpen: boolean;
  paywallFeature: ProFeatureKey | null;
  openPaywall: (feature?: ProFeatureKey) => void;
  closePaywall: () => void;
  requirePro: (feature: ProFeatureKey) => boolean;
  purchasePlan: (plan: ProPlanId) => Promise<{ ok: boolean; message: string }>;
  restorePurchases: () => Promise<{ ok: boolean; message: string }>;
  redeemTesterCode: (code: string) => { ok: boolean; message: string };
  deactivateTesterMode: () => void;
}

const DEFAULT_CONTEXT: ProEntitlementContextValue = {
  isEnforced: false,
  isPro: true,
  isMobileGated: false,
  entitlementSource: "web_free",
  activePlan: null,
  storePrices: {},
  paywallOpen: false,
  paywallFeature: null,
  openPaywall: () => {},
  closePaywall: () => {},
  requirePro: () => true,
  purchasePlan: async () => ({ ok: false, message: "Billing unavailable." }),
  restorePurchases: async () => ({ ok: false, message: "Restore unavailable." }),
  redeemTesterCode: () => ({ ok: false, message: "Tester redeem disabled." }),
  deactivateTesterMode: () => {},
};

const ProEntitlementContext =
  createContext<ProEntitlementContextValue>(DEFAULT_CONTEXT);

function getNativePurchasesPlugin(): NativePurchasesPlugin | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    Purchases?: NativePurchasesPlugin;
    Capacitor?: {
      Plugins?: {
        Purchases?: NativePurchasesPlugin;
      };
    };
  };
  return win.Purchases ?? win.Capacitor?.Plugins?.Purchases ?? null;
}

function resolvePlanFromProductId(productId?: string): ProPlanId | null {
  if (!productId) return null;
  if (productId.includes("quarterly")) return "quarterly";
  if (productId.includes("monthly")) return "monthly";
  return null;
}

export function ProEntitlementProvider({ children }: { children: ReactNode }) {
  const [isEnforced, setIsEnforced] = useState(false);
  const [testerPro, setTesterPro] = useState(false);
  const [storePro, setStorePro] = useState(false);
  const [activeStorePlan, setActiveStorePlan] = useState<ProPlanId | null>(null);
  const [storePrices, setStorePrices] = useState<StorePricesState>({});
  const [paywallOpen, setPaywallOpen] = useState(false);
  const [paywallFeature, setPaywallFeature] = useState<ProFeatureKey | null>(null);

  useEffect(() => {
    let active = true;

    queueMicrotask(() => {
      if (!active) return;
      const enforced = detectMobilePaywallEnforced();
      const storedTester = readStoredTesterPro();
      setIsEnforced(enforced);
      setTesterPro(storedTester);

      if (!enforced) return;

      const plugin = getNativePurchasesPlugin();
      if (!plugin) return;

      if (plugin.getCustomerInfo) {
        void plugin
          .getCustomerInfo()
          .then((res) => {
            if (!active) return;
            const proEnt = res?.customerInfo?.entitlements?.active?.pro;
            if (proEnt?.isActive) {
              setStorePro(true);
              setActiveStorePlan(
                resolvePlanFromProductId(proEnt.productIdentifier),
              );
            }
          })
          .catch(() => {
            // Keep offline local status safely
          });
      }

      if (plugin.getOfferings) {
        void plugin
          .getOfferings()
          .then((res) => {
            if (!active) return;
            const pkgs = res?.current?.availablePackages ?? [];
            const nextPrices: StorePricesState = {};
            for (const pkg of pkgs) {
              const id = pkg.product?.identifier || "";
              const price = pkg.product?.priceString;
              if (!price) continue;
              if (id.includes(PRO_PLANS.monthly.productId) || id.includes("monthly")) {
                nextPrices.monthly = price;
              } else if (
                id.includes(PRO_PLANS.quarterly.productId) ||
                id.includes("quarterly")
              ) {
                nextPrices.quarterly = price;
              }
            }
            if (nextPrices.monthly || nextPrices.quarterly) {
              setStorePrices(nextPrices);
            }
          })
          .catch(() => {
            // Fall back to region-aware pricing labels cleanly
          });
      }
    });

    return () => {
      active = false;
    };
  }, []);

  const isPro = !isEnforced || storePro || testerPro;
  const isMobileGated = isEnforced && !isPro;

  const entitlementSource: EntitlementSource = !isEnforced
    ? "web_free"
    : storePro
      ? "store_subscription"
      : testerPro
        ? "tester_redeem"
        : "free";

  const activePlan: ProPlanId | null = storePro
    ? activeStorePlan
    : testerPro
      ? "quarterly"
      : null;

  const openPaywall = useCallback((feature?: ProFeatureKey) => {
    setPaywallFeature(feature ?? null);
    setPaywallOpen(true);
  }, []);

  const closePaywall = useCallback(() => {
    setPaywallOpen(false);
  }, []);

  const requirePro = useCallback(
    (feature: ProFeatureKey): boolean => {
      if (!isEnforced || storePro || testerPro) return true;
      setPaywallFeature(feature);
      setPaywallOpen(true);
      return false;
    },
    [isEnforced, storePro, testerPro],
  );

  const purchasePlan = useCallback(
    async (plan: ProPlanId): Promise<{ ok: boolean; message: string }> => {
      const plugin = getNativePurchasesPlugin();
      if (!plugin?.getOfferings || !plugin?.purchasePackage) {
        const testerHint = TESTER_REDEEM_ENABLED
          ? " Untuk uji coba internal, buka Settings → About lalu tap Version 7× untuk memasukkan kode Tester Pro."
          : "";
        return {
          ok: false,
          message: `Google Play Billing aktif otomatis setelah build .aab dihubungkan ke Google Play Console (Internal Testing / Production) dan RevenueCat.${testerHint}`,
        };
      }

      try {
        const offerings = await plugin.getOfferings();
        const pkgs = offerings?.current?.availablePackages ?? [];
        const targetId = PRO_PLANS[plan].productId;
        const pkg = pkgs.find(
          (p) =>
            p.product?.identifier === targetId ||
            (p.identifier ?? "").toLowerCase().includes(plan),
        );
        if (!pkg) {
          return {
            ok: false,
            message: `Paket ${PRO_PLANS[plan].titleId} (${targetId}) belum aktif di Play Console Offering.`,
          };
        }
        const purchaseRes = await plugin.purchasePackage({ aPackage: pkg });
        const proActive = Boolean(
          purchaseRes?.customerInfo?.entitlements?.active?.pro?.isActive,
        );
        if (proActive) {
          setStorePro(true);
          setActiveStorePlan(plan);
          setPaywallOpen(false);
          return {
            ok: true,
            message: "Langganan Bumantara Pro berhasil diaktifkan!",
          };
        }
        return {
          ok: false,
          message: "Pembelian belum terkonfirmasi aktif.",
        };
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : "Transaksi dibatalkan atau gagal diproses.";
        return { ok: false, message: msg };
      }
    },
    [],
  );

  const restorePurchases = useCallback(async (): Promise<{
    ok: boolean;
    message: string;
  }> => {
    if (testerPro && TESTER_REDEEM_ENABLED) {
      setPaywallOpen(false);
      return {
        ok: true,
        message: "Akses Tester Pro sedang aktif di perangkat ini.",
      };
    }
    const plugin = getNativePurchasesPlugin();
    if (!plugin?.restorePurchases) {
      return {
        ok: false,
        message:
          "Tidak ditemukan langganan aktif Google Play di perangkat ini (pastikan terpasang dari Play Store Testing/Production).",
      };
    }

    try {
      const res = await plugin.restorePurchases();
      const proEnt = res?.customerInfo?.entitlements?.active?.pro;
      if (proEnt?.isActive) {
        setStorePro(true);
        setActiveStorePlan(resolvePlanFromProductId(proEnt.productIdentifier));
        setPaywallOpen(false);
        return {
          ok: true,
          message: "Langganan Bumantara Pro berhasil dipulihkan!",
        };
      }
      return {
        ok: false,
        message: "Belum ada langganan Bumantara Pro aktif di akun Google ini.",
      };
    } catch (err) {
      return {
        ok: false,
        message:
          err instanceof Error ? err.message : "Gagal memulihkan pembelian.",
      };
    }
  }, [testerPro]);

  const redeemTesterCode = useCallback(
    (code: string): { ok: boolean; message: string } => {
      if (!TESTER_REDEEM_ENABLED) {
        return {
          ok: false,
          message: "Mode Tester Redeem dinonaktifkan di build produksi.",
        };
      }
      if (!validateTesterRedeemCode(code, TESTER_REDEEM_ENABLED)) {
        return {
          ok: false,
          message: "Kode tester tidak valid. Periksa kembali kode undangan Anda.",
        };
      }
      writeStoredTesterPro(true);
      setTesterPro(true);
      setPaywallOpen(false);
      return {
        ok: true,
        message: "Tester Pro aktif! Seluruh fitur Bumantara Pro kini terbuka.",
      };
    },
    [],
  );

  const deactivateTesterMode = useCallback(() => {
    writeStoredTesterPro(false);
    setTesterPro(false);
  }, []);

  const value = useMemo<ProEntitlementContextValue>(
    () => ({
      isEnforced,
      isPro,
      isMobileGated,
      entitlementSource,
      activePlan,
      storePrices,
      paywallOpen,
      paywallFeature,
      openPaywall,
      closePaywall,
      requirePro,
      purchasePlan,
      restorePurchases,
      redeemTesterCode,
      deactivateTesterMode,
    }),
    [
      isEnforced,
      isPro,
      isMobileGated,
      entitlementSource,
      activePlan,
      storePrices,
      paywallOpen,
      paywallFeature,
      openPaywall,
      closePaywall,
      requirePro,
      purchasePlan,
      restorePurchases,
      redeemTesterCode,
      deactivateTesterMode,
    ],
  );

  return (
    <ProEntitlementContext.Provider value={value}>
      {children}
      {paywallOpen && <ProPaywallModal />}
    </ProEntitlementContext.Provider>
  );
}

export function useProEntitlement(): ProEntitlementContextValue {
  return useContext(ProEntitlementContext);
}
