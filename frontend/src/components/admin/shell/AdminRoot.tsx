"use client";

import { useCallback, useEffect, useState } from "react";

import { LegacyAdsBridge } from "../bridges/LegacyAdsBridge";
import { LegacyMoviesBridge } from "../bridges/LegacyMoviesBridge";
import { LegacyStudioBridge } from "../bridges/LegacyStudioBridge";
import { RoomsPlaceholderBridge } from "../bridges/RoomsPlaceholderBridge";
import { StreamingBridge } from "../bridges/StreamingBridge";
import { OverviewWorkspace } from "../overview/OverviewWorkspace";
import { RbacAndSecurityWorkspace } from "../rbac/RbacAndSecurityWorkspace";
import { getAdminAuthStatus, getUsersSummary, logoutAdmin } from "../shared/admin-api";
import {
  hasAdminPerm,
  type AdminAuthState,
  type AdminWorkspaceId,
} from "../shared/admin-types";
import { AdminAuthGate } from "../shared/AdminAuthGate";
import { UsersWorkspace } from "../users/UsersWorkspace";
import { ADMIN_WORKSPACES, AdminWorkspaceShell } from "./AdminWorkspaceShell";

const INITIAL_AUTH: AdminAuthState = {
  loaded: false,
  authenticated: false,
  user: null,
  needsSetup: false,
  tokenConfigured: false,
  writable: false,
  adminSlug: "admin",
};

export function AdminRoot() {
  const [auth, setAuth] = useState<AdminAuthState>(INITIAL_AUTH);
  const [workspace, setWorkspace] = useState<AdminWorkspaceId>("overview");
  const [round, setRound] = useState(0);
  const [unreadSupportCount, setUnreadSupportCount] = useState(0);
  const [toast, setToast] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const notify = useCallback((kind: "ok" | "err", text: string) => {
    setToast({ kind, text });
  }, []);

  const refresh = useCallback(() => {
    setRound((n) => n + 1);
  }, []);

  const syncAuth = useCallback(async () => {
    try {
      const data = await getAdminAuthStatus();
      setAuth({ loaded: true, ...data });
    } catch {
      setAuth((prev) => ({ ...prev, loaded: true }));
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function init() {
      try {
        const data = await getAdminAuthStatus();
        if (cancelled) return;
        setAuth({ loaded: true, ...data });
        if (data.authenticated && data.user && !hasAdminPerm(data.user, "overview", "view")) {
          const first = ADMIN_WORKSPACES.find((w) => hasAdminPerm(data.user, w.id, "view"));
          if (first) setWorkspace(first.id);
        }
      } catch {
        if (!cancelled) setAuth((prev) => ({ ...prev, loaded: true }));
      }
    }
    init();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!auth.authenticated || !hasAdminPerm(auth.user, "users", "view")) return;
    let cancelled = false;

    async function loadBadge() {
      try {
        const stats = await getUsersSummary();
        if (!cancelled) setUnreadSupportCount(stats.unreadSupportCount ?? 0);
      } catch {
        // Bo qua loi tam thoi khi tai huy hieu ho tro.
      }
    }

    loadBadge();
    return () => {
      cancelled = true;
    };
  }, [auth.authenticated, auth.user, round]);

  const handleLogout = useCallback(async () => {
    await logoutAdmin().catch(() => undefined);
    setAuth((prev) => ({ ...prev, authenticated: false, user: null }));
    setUnreadSupportCount(0);
  }, []);

  if (!auth.loaded) {
    return (
      <div className="mx-auto max-w-4xl px-6 py-20">
        <div className="skeleton h-48 rounded-2xl" />
      </div>
    );
  }

  if (!auth.authenticated || !auth.user) {
    return (
      <AdminAuthGate
        auth={auth}
        onAuthenticated={async () => {
          await syncAuth();
          notify("ok", "Đăng nhập quản trị thành công.");
          refresh();
        }}
      />
    );
  }

  const currentUser = auth.user;
  const activeWorkspace: AdminWorkspaceId = hasAdminPerm(currentUser, workspace, "view")
    ? workspace
    : ADMIN_WORKSPACES.find((w) => hasAdminPerm(currentUser, w.id, "view"))?.id ?? "overview";

  return (
    <AdminWorkspaceShell
      user={currentUser}
      activeWorkspace={activeWorkspace}
      unreadSupportCount={unreadSupportCount}
      toast={toast}
      onDismissToast={() => setToast(null)}
      onSelectWorkspace={setWorkspace}
      onRefresh={refresh}
      onLogout={() => void handleLogout()}
    >
      {!hasAdminPerm(currentUser, activeWorkspace, "view") ? (
        <div className="rounded-2xl border border-border bg-surface/80 p-6 text-xs text-muted">
          Tài khoản hiện tại không có quyền xem bất kỳ phân hệ quản trị nào. Vui lòng liên hệ Super Admin.
        </div>
      ) : activeWorkspace === "overview" ? (
        <OverviewWorkspace
          user={currentUser}
          writable={auth.writable}
          round={round}
          onNotify={notify}
          onRefresh={refresh}
          onNavigate={setWorkspace}
        />
      ) : activeWorkspace === "studio" ? (
        <LegacyStudioBridge user={currentUser} round={round} onNotify={notify} />
      ) : activeWorkspace === "ads" ? (
        <LegacyAdsBridge user={currentUser} round={round} onNotify={notify} onRefresh={refresh} />
      ) : activeWorkspace === "movies" ? (
        <LegacyMoviesBridge user={currentUser} round={round} onNotify={notify} onRefresh={refresh} />
      ) : activeWorkspace === "streaming" ? (
        <StreamingBridge user={currentUser} round={round} onNotify={notify} />
      ) : activeWorkspace === "rooms" ? (
        <RoomsPlaceholderBridge />
      ) : activeWorkspace === "users" ? (
        <UsersWorkspace user={currentUser} round={round} onNotify={notify} onRefresh={refresh} />
      ) : (
        <RbacAndSecurityWorkspace
          user={currentUser}
          round={round}
          onNotify={notify}
          onRefresh={refresh}
        />
      )}
    </AdminWorkspaceShell>
  );
}
