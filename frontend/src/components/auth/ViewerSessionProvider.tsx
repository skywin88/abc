"use client";

import { usePathname, useRouter, useSelectedLayoutSegments } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import {
  hydrateStorageValue,
  onStorageMutation,
  readStorageJson,
  scopedKey,
  setStorageScope,
} from "@/lib/browser-store";
import type { ViewerSessionMode } from "@/lib/viewer-auth";

export interface ViewerUser {
  id: string;
  email: string | null;
  name: string;
  color: string;
  createdAt: number;
  vipActive?: boolean;
  verified?: boolean;
  tier?: string;
}

export interface ViewerWarning {
  id: string;
  title: string;
  message: string;
  severity: string;
  createdAt?: string;
  target?: string;
}

export interface BanNotice {
  reason: string;
  ipBlocked: boolean;
  banned: boolean;
  forcedLogout: boolean;
  expiresAt?: string | null;
}

export interface ViewerSessionState {
  loaded: boolean;
  authenticated: boolean;
  mode: ViewerSessionMode | null;
  user: ViewerUser | null;
  vipActive: boolean;
  verified: boolean;
  tier: string;
  pendingWarnings: ViewerWarning[];
  unreadSupportCount: number;
  banNotice: BanNotice | null;
  refreshSession: () => Promise<void>;
  pulseNow: (force?: boolean) => Promise<void>;
  ackWarning: (id: string) => Promise<void>;
  refreshSupportCount: (count?: number) => void;
  updateAccountProfile: (changes: { name?: string; color?: string }) => Promise<void>;
  logout: () => Promise<void>;
}

interface SessionPayload {
  authenticated?: boolean;
  mode?: ViewerSessionMode | null;
  user?: ViewerUser | null;
  vipActive?: boolean;
  verified?: boolean;
  tier?: string;
}

interface PulsePayload {
  vipActive?: boolean;
  vip?: boolean;
  verified?: boolean;
  tier?: string;
  pendingWarnings?: unknown[];
  warnings?: unknown[];
  unreadSupportCount?: number;
  configVersion?: number;
  forcedLogout?: boolean;
  banned?: boolean;
  ipBlocked?: boolean;
  banReason?: string;
  reason?: string;
  message?: string;
  banExpiresAt?: string | null;
}

const PULSE_INTERVAL_MS = 45_000;
const PULSE_DEDUP_MS = 5_000;

const DEFAULT_STATE: ViewerSessionState = {
  loaded: false,
  authenticated: false,
  mode: null,
  user: null,
  vipActive: false,
  verified: false,
  tier: "free",
  pendingWarnings: [],
  unreadSupportCount: 0,
  banNotice: null,
  refreshSession: async () => undefined,
  pulseNow: async () => undefined,
  ackWarning: async () => undefined,
  refreshSupportCount: () => undefined,
  updateAccountProfile: async () => undefined,
  logout: async () => undefined,
};

const ViewerSessionContext = createContext<ViewerSessionState>(DEFAULT_STATE);

const LEGACY_KEYS = [
  ["rapphim.favorites", "favorites"],
  ["rapphim.history", "history"],
  ["rapphim.searches", "searches"],
  ["rapphim.positions", "positions"],
  ["rapphim.intro", "intro"],
  ["rapphim.chapters", "chapters"],
  ["rapphim.profile", "profile"],
] as const;

function migrateLegacyToGuestOnce() {
  if (typeof window === "undefined") return;
  try {
    for (const [legacyKey, base] of LEGACY_KEYS) {
      const targetKey = scopedKey(base, "guest");
      if (window.localStorage.getItem(targetKey) !== null) continue;
      const raw = window.localStorage.getItem(legacyKey);
      if (raw !== null) {
        hydrateStorageValue(targetKey, JSON.parse(raw));
      }
    }
  } catch {
    // Bo qua neu trinh duyet han che localStorage.
  }
}

function normalizeWarnings(rawList: unknown): ViewerWarning[] {
  if (!Array.isArray(rawList)) return [];
  const result: ViewerWarning[] = [];
  for (const entry of rawList) {
    if (!entry || typeof entry !== "object") continue;
    const item = entry as Record<string, unknown>;
    const id = typeof item.id === "string" ? item.id.trim() : "";
    const message = typeof item.message === "string" ? item.message.trim() : "";
    const title = typeof item.title === "string" ? item.title.trim() : "";
    if (!id || (!message && !title)) continue;
    result.push({
      id,
      title: title || "Cảnh báo từ Quản trị viên",
      message,
      severity: typeof item.severity === "string" && item.severity.trim() ? item.severity.trim() : "info",
      createdAt: typeof item.createdAt === "string" ? item.createdAt : undefined,
      target: typeof item.target === "string" ? item.target : undefined,
    });
  }
  return result;
}

export function ViewerSessionProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname() || "/";
  const segments = useSelectedLayoutSegments();
  const isBypassPulseRoute =
    pathname === "/login" ||
    segments[0] === "(admin)" ||
    segments[0] === "admin" ||
    pathname.startsWith("/admin") ||
    pathname.startsWith("/cms");

  const [loaded, setLoaded] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [mode, setMode] = useState<ViewerSessionMode | null>(null);
  const [user, setUser] = useState<ViewerUser | null>(null);
  const [vipActive, setVipActive] = useState(false);
  const [verified, setVerified] = useState(false);
  const [tier, setTier] = useState("free");
  const [pendingWarnings, setPendingWarnings] = useState<ViewerWarning[]>([]);
  const [unreadSupportCount, setUnreadSupportCount] = useState(0);
  const [banNotice, setBanNotice] = useState<BanNotice | null>(null);

  const activeUserIdRef = useRef<string | null>(null);
  const syncTimerRef = useRef<number | null>(null);
  const lastPulseAtRef = useRef(0);
  const pulseInFlightRef = useRef<Promise<void> | null>(null);
  const lastConfigVersionRef = useRef<number | null>(null);
  const prevVipRef = useRef<boolean | null>(null);

  const hydrateUserLibrary = useCallback(async (userId: string) => {
    const scope = `u.${userId}`;
    try {
      const res = await fetch("/api/auth/library", { cache: "no-store" });
      if (!res.ok) return;
      const json = (await res.json().catch(() => null)) as {
        data?: {
          favorites?: unknown[];
          history?: unknown[];
          searches?: unknown[];
          positions?: Record<string, number>;
        };
      } | null;
      const lib = json?.data;
      if (!lib || activeUserIdRef.current !== userId) return;

      if (Array.isArray(lib.favorites)) {
        hydrateStorageValue(scopedKey("favorites", scope), lib.favorites);
      }
      if (Array.isArray(lib.history)) {
        hydrateStorageValue(scopedKey("history", scope), lib.history);
      }
      if (Array.isArray(lib.searches)) {
        hydrateStorageValue(scopedKey("searches", scope), lib.searches);
      }
      if (lib.positions && typeof lib.positions === "object" && !Array.isArray(lib.positions)) {
        hydrateStorageValue(scopedKey("positions", scope), lib.positions);
      }
    } catch {
      // Giu cache local hien co khi mang tam gian doan.
    }
  }, []);

  const applySessionPayload = useCallback(
    (data: SessionPayload | null | undefined) => {
      if (!data?.authenticated || !data.mode || !data.user) {
        activeUserIdRef.current = null;
        setStorageScope("guest");
        setAuthenticated(false);
        setMode(null);
        setUser(null);
        setVipActive(false);
        setVerified(false);
        setTier("free");
        prevVipRef.current = false;
        setLoaded(true);
        return;
      }

      setAuthenticated(true);
      setMode(data.mode);
      setUser(data.user);

      const nextVip = Boolean(data.vipActive ?? data.user.vipActive);
      const nextVerified = Boolean(data.verified ?? data.user.verified);
      const nextTier =
        typeof data.tier === "string" && data.tier
          ? data.tier
          : typeof data.user.tier === "string" && data.user.tier
            ? data.user.tier
            : nextVip
              ? "vip"
              : "free";
      setVipActive(nextVip);
      setVerified(nextVerified);
      setTier(nextTier);
      prevVipRef.current = nextVip;

      if (data.mode === "guest") {
        activeUserIdRef.current = null;
        migrateLegacyToGuestOnce();
        setStorageScope("guest");
      } else {
        const userId = data.user.id;
        const scope = `u.${userId}`;
        activeUserIdRef.current = userId;
        setStorageScope(scope);
        hydrateStorageValue(scopedKey("profile", scope), {
          name: data.user.name,
          color: data.user.color,
          createdAt: data.user.createdAt,
        });
        void hydrateUserLibrary(userId);
      }
      setLoaded(true);
    },
    [hydrateUserLibrary],
  );

  const refreshSession = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/session", { cache: "no-store" });
      const json = (await res.json().catch(() => null)) as {
        data?: SessionPayload;
      } | null;
      applySessionPayload(json?.data);
    } catch {
      setLoaded(true);
    }
  }, [applySessionPayload]);

  const pulseNow = useCallback(
    async (force = false) => {
      if (isBypassPulseRoute) return;
      if (pulseInFlightRef.current) {
        await pulseInFlightRef.current;
        return;
      }
      const now = Date.now();
      if (!force && now - lastPulseAtRef.current < PULSE_DEDUP_MS) {
        return;
      }
      lastPulseAtRef.current = now;

      const task = (async () => {
        try {
          const res = await fetch("/api/auth/pulse", {
            method: "POST",
            cache: "no-store",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ path: pathname }),
          });

          if (res.status === 404 || res.status === 405 || res.status >= 500) {
            return;
          }

          const json = (await res.json().catch(() => null)) as {
            data?: PulsePayload;
            message?: string;
          } | null;
          const data = json?.data;

          if (res.status === 403 || data?.banned || data?.ipBlocked) {
            const isIpBlocked = Boolean(data?.ipBlocked);
            const isBanned = Boolean(data?.banned) || res.status === 403;
            const reason =
              (typeof data?.banReason === "string" && data.banReason) ||
              (typeof data?.reason === "string" && data.reason) ||
              (typeof data?.message === "string" && data.message) ||
              (typeof json?.message === "string" && json.message) ||
              (isIpBlocked
                ? "Địa chỉ IP của bạn đang bị tạm hạn chế truy cập."
                : "Tài khoản của bạn đã bị khoá bởi quản trị viên.");

            if (isBanned || data?.forcedLogout) {
              activeUserIdRef.current = null;
              setAuthenticated(false);
              setMode(null);
              setUser(null);
              setVipActive(false);
              setVerified(false);
              setTier("free");
              setStorageScope("guest");
            }

            setBanNotice({
              reason,
              ipBlocked: isIpBlocked,
              banned: isBanned,
              forcedLogout: Boolean(data?.forcedLogout),
              expiresAt: typeof data?.banExpiresAt === "string" ? data.banExpiresAt : null,
            });
            return;
          }

          if (res.status === 401 || data?.forcedLogout) {
            activeUserIdRef.current = null;
            setAuthenticated(false);
            setMode(null);
            setUser(null);
            setVipActive(false);
            setVerified(false);
            setTier("free");
            setPendingWarnings([]);
            setBanNotice(null);
            setStorageScope("guest");
            router.replace("/login");
            return;
          }

          if (!res.ok || !data) return;

          setBanNotice(null);

          const nextVip =
            typeof data.vipActive === "boolean"
              ? data.vipActive
              : typeof data.vip === "boolean"
                ? data.vip
                : prevVipRef.current ?? false;
          setVipActive(nextVip);

          if (prevVipRef.current !== null && prevVipRef.current !== nextVip) {
            window.dispatchEvent(new CustomEvent("rapphim:config-sync"));
          }
          prevVipRef.current = nextVip;

          if (typeof data.verified === "boolean") {
            setVerified(data.verified);
          }
          if (typeof data.tier === "string" && data.tier.trim()) {
            setTier(data.tier.trim());
          }

          const rawWarnings = Array.isArray(data.pendingWarnings)
            ? data.pendingWarnings
            : Array.isArray(data.warnings)
              ? data.warnings
              : null;
          if (rawWarnings) {
            setPendingWarnings(normalizeWarnings(rawWarnings));
          }

          if (typeof data.unreadSupportCount === "number" && Number.isFinite(data.unreadSupportCount)) {
            setUnreadSupportCount(Math.max(0, data.unreadSupportCount));
          }

          if (typeof data.configVersion === "number" && Number.isFinite(data.configVersion)) {
            if (
              lastConfigVersionRef.current === null ||
              data.configVersion > lastConfigVersionRef.current
            ) {
              lastConfigVersionRef.current = data.configVersion;
              window.dispatchEvent(
                new CustomEvent("rapphim:config-sync", { detail: data.configVersion }),
              );
            }
          }
        } catch {
          // Giu nguyen trang thai hien co khi mang tam gian doan.
        } finally {
          pulseInFlightRef.current = null;
        }
      })();

      pulseInFlightRef.current = task;
      await task;
    },
    [isBypassPulseRoute, pathname, router],
  );

  const ackWarning = useCallback(async (id: string) => {
    const cleanId = id.trim();
    if (!cleanId) return;
    setPendingWarnings((prev) => prev.filter((item) => item.id !== cleanId));
    try {
      await fetch("/api/auth/warnings", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: cleanId }),
      });
    } catch {
      // Lan pulse tiep theo se dong bo lai neu mang tam gian doan.
    }
  }, []);

  const refreshSupportCount = useCallback((count?: number) => {
    if (typeof count === "number" && Number.isFinite(count)) {
      setUnreadSupportCount(Math.max(0, count));
      return;
    }
    void pulseNow(true);
  }, [pulseNow]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/auth/session", { cache: "no-store" })
      .then((res) => res.json().catch(() => null))
      .then((json: { data?: SessionPayload } | null) => {
        if (!cancelled) applySessionPayload(json?.data);
      })
      .catch(() => {
        if (!cancelled) setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [applySessionPayload]);

  // Tham do pulse nhe moi 45s + khi mount/focus/tab hien thi (dedup toi da 1 lan / 5s).
  useEffect(() => {
    if (isBypassPulseRoute) return;

    const mountTimer = window.setTimeout(() => {
      void pulseNow(false);
    }, 150);

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void pulseNow(false);
      }
    }, PULSE_INTERVAL_MS);

    const onFocus = () => {
      void pulseNow(false);
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void pulseNow(false);
      }
    };

    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      window.clearTimeout(mountTimer);
      window.clearInterval(intervalId);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [isBypassPulseRoute, pulseNow]);

  // Dong bo thu vien cua User len backend (debounce 600ms) moi khi co thay doi cuc bo.
  useEffect(() => {
    if (mode !== "user" || !user?.id) return;
    const userId = user.id;
    const scope = `u.${userId}`;
    const watched = new Set([
      scopedKey("favorites", scope),
      scopedKey("history", scope),
      scopedKey("searches", scope),
      scopedKey("positions", scope),
    ]);

    const pushLibrary = () => {
      const payload = {
        favorites: readStorageJson<unknown[]>(scopedKey("favorites", scope), [], (v) =>
          Array.isArray(v) ? v : null,
        ),
        history: readStorageJson<unknown[]>(scopedKey("history", scope), [], (v) =>
          Array.isArray(v) ? v : null,
        ),
        searches: readStorageJson<unknown[]>(scopedKey("searches", scope), [], (v) =>
          Array.isArray(v) ? v : null,
        ),
        positions: readStorageJson<Record<string, number>>(
          scopedKey("positions", scope),
          {},
          (v) =>
            typeof v === "object" && v !== null && !Array.isArray(v)
              ? (v as Record<string, number>)
              : null,
        ),
      };

      void fetch("/api/auth/library", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      }).catch(() => undefined);
    };

    const unsubscribe = onStorageMutation((changedKey) => {
      if (!watched.has(changedKey)) return;
      if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = window.setTimeout(pushLibrary, 600);
    });

    return () => {
      unsubscribe();
      if (syncTimerRef.current) {
        window.clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
    };
  }, [mode, user?.id]);

  const updateAccountProfile = useCallback(
    async (changes: { name?: string; color?: string }) => {
      try {
        const res = await fetch("/api/auth/session", {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(changes),
        });
        const json = (await res.json().catch(() => null)) as {
          data?: { user?: ViewerUser | null };
        } | null;
        if (res.ok && json?.data?.user) {
          setUser(json.data.user);
        }
      } catch {
        // Bo qua neu mat mang tam thoi.
      }
    },
    [],
  );

  const logout = useCallback(async () => {
    if (syncTimerRef.current) {
      window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }
    try {
      await fetch("/api/auth/session", { method: "DELETE" });
    } catch {
      // Van chuyen ve man hinh dang nhap ke ca khi mang loi.
    }
    activeUserIdRef.current = null;
    setAuthenticated(false);
    setMode(null);
    setUser(null);
    setVipActive(false);
    setVerified(false);
    setTier("free");
    setPendingWarnings([]);
    setUnreadSupportCount(0);
    setBanNotice(null);
    setStorageScope("guest");
    window.location.assign("/login");
  }, []);

  const value = useMemo<ViewerSessionState>(
    () => ({
      loaded,
      authenticated,
      mode,
      user,
      vipActive,
      verified,
      tier,
      pendingWarnings,
      unreadSupportCount,
      banNotice,
      refreshSession,
      pulseNow,
      ackWarning,
      refreshSupportCount,
      updateAccountProfile,
      logout,
    }),
    [
      loaded,
      authenticated,
      mode,
      user,
      vipActive,
      verified,
      tier,
      pendingWarnings,
      unreadSupportCount,
      banNotice,
      refreshSession,
      pulseNow,
      ackWarning,
      refreshSupportCount,
      updateAccountProfile,
      logout,
    ],
  );

  return <ViewerSessionContext.Provider value={value}>{children}</ViewerSessionContext.Provider>;
}

export function useViewerSession(): ViewerSessionState {
  return useContext(ViewerSessionContext);
}
