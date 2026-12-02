/* Lucian UX/UI Prompt #039, #228 & #403 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#403 */
"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent } from "react";

import { useShell } from "@/components/layout/ShellContext";
import { FilmReelIcon, MoonIcon, SunIcon, ThinUserIcon } from "@/components/ui/icons";
import { isSafeRedirectPath } from "@/lib/viewer-auth";

type AuthMode = "login" | "register";

/**
 * Man hinh Auth Gate (/login):
 * - Port Lucian #039 (Sliding pill tabs) & #403 (Floating-label form + eye toggle + error shake + morph button).
 * - Ho tro 3 luong: Dang nhap, Dang ky (tu dong dang nhap) va Tiep tuc voi tu cach Khach (1 click).
 * - Dong bo theme Sang/Toi qua --ux-* tokens.
 */
export function LoginGateClient({ nextPath }: { nextPath?: string }) {
  const { theme, toggleTheme } = useShell();
  const safeNext = isSafeRedirectPath(nextPath);

  const [tab, setTab] = useState<AuthMode>("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [focusedField, setFocusedField] = useState<"name" | "email" | "password" | null>(null);
  const [errorField, setErrorField] = useState<"name" | "email" | "password" | "form" | null>(null);
  const [shakeTick, setShakeTick] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [status, setStatus] = useState<"idle" | "busy" | "ok" | "guest">("idle");

  const pillRef = useRef<HTMLSpanElement>(null);
  const loginTabRef = useRef<HTMLButtonElement>(null);
  const registerTabRef = useRef<HTMLButtonElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);

  const handleCardPointerMove = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    const el = cardRef.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const rect = el.getBoundingClientRect();
    el.style.setProperty("--cx", `${(event.clientX - rect.left).toFixed(1)}px`);
    el.style.setProperty("--cy", `${(event.clientY - rect.top).toFixed(1)}px`);
    el.style.setProperty("--co", "1");
  }, []);

  const handleCardPointerLeave = useCallback(() => {
    cardRef.current?.style.setProperty("--co", "0.45");
  }, []);

  useEffect(() => {
    const syncPill = () => {
      const btn = tab === "login" ? loginTabRef.current : registerTabRef.current;
      const pill = pillRef.current;
      if (!btn || !pill) return;
      pill.style.setProperty("--x", `${btn.offsetLeft}px`);
      pill.style.setProperty("--w", `${btn.offsetWidth}px`);
    };
    syncPill();
    window.addEventListener("resize", syncPill);
    return () => window.removeEventListener("resize", syncPill);
  }, [tab]);

  function triggerError(field: "name" | "email" | "password" | "form", message: string) {
    setErrorField(field);
    setErrorMsg(message);
    setShakeTick((n) => n + 1);
  }

  function switchTab(next: AuthMode) {
    if (status === "busy" || status === "ok" || status === "guest") return;
    setTab(next);
    setErrorField(null);
    setErrorMsg(null);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (status !== "idle") return;

    const cleanEmail = email.trim();
    if (tab === "register" && name.trim().length > 0 && name.trim().length < 2) {
      triggerError("name", "Tên hiển thị tối thiểu 2 ký tự.");
      return;
    }
    if (!/^\S+@\S+\.\S+$/.test(cleanEmail)) {
      triggerError("email", "Vui lòng nhập địa chỉ email hợp lệ.");
      return;
    }
    if (password.length < 6) {
      triggerError("password", "Mật khẩu tối thiểu 6 ký tự.");
      return;
    }

    setErrorField(null);
    setErrorMsg(null);
    setStatus("busy");

    try {
      const res = await fetch("/api/auth/session", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: tab,
          email: cleanEmail,
          password,
          name: tab === "register" ? name.trim() : undefined,
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        code?: string;
        message?: string;
      } | null;

      if (!res.ok) {
        setStatus("idle");
        const field = json?.code === "EMAIL_EXISTS" ? "email" : "password";
        triggerError(field, json?.message ?? "Không thể xác thực, vui lòng thử lại.");
        return;
      }

      setStatus("ok");
      window.setTimeout(() => {
        window.location.assign(safeNext);
      }, 320);
    } catch {
      setStatus("idle");
      triggerError("form", "Không kết nối được tới máy chủ. Vui lòng thử lại.");
    }
  }

  async function handleGuest() {
    if (status !== "idle") return;
    setErrorField(null);
    setErrorMsg(null);
    setStatus("guest");

    try {
      const res = await fetch("/api/auth/session", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "guest" }),
      });
      if (!res.ok) {
        setStatus("idle");
        triggerError("form", "Không thể tạo phiên Khách.");
        return;
      }
      window.location.assign(safeNext);
    } catch {
      setStatus("idle");
      triggerError("form", "Không kết nối được tới máy chủ.");
    }
  }

  return (
    <div className="ux relative flex min-h-screen w-full items-center justify-center overflow-hidden bg-canvas px-4 py-10 text-fg">
      <style>{`
        .u039-tabs{position:relative;display:flex;padding:5px;border-radius:999px;background:var(--ux-page);box-shadow:0 0 0 1px var(--ux-line)}
        .u039-pill{position:absolute;left:0;top:5px;bottom:5px;width:var(--w,140px);border-radius:999px;background:var(--ux-ink);transform:translateX(var(--x,5px));box-shadow:0 8px 16px -10px var(--ux-shadow-strong);transition:transform .5s var(--ux-spring),width .5s var(--ux-spring)}
        .u039-tab{position:relative;flex:1;height:40px;border:0;padding:0 12px;border-radius:999px;background:none;font-size:13.5px;font-weight:700;color:var(--ux-ink-2);white-space:nowrap;transition:color .3s var(--ux-ease)}
        .u039-tab[aria-selected="true"]{color:var(--ux-page)}
        .u403-f{position:relative;height:54px;border-radius:14px;background:var(--ux-page);box-shadow:inset 0 0 0 1px var(--ux-line-2);transition:box-shadow .2s}
        .u403-f+.u403-f{margin-top:12px}
        .u403-f:hover{box-shadow:inset 0 0 0 1px var(--ux-ink-3)}
        .u403-f.is-f{box-shadow:inset 0 0 0 1.5px var(--ux-accent),0 0 0 4px var(--ux-accent-soft)}
        .u403-f.is-err{box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--ux-danger) 55%,transparent)}
        .u403-f::after{content:"";position:absolute;left:12px;right:12px;bottom:-1px;height:2px;border-radius:2px;background:var(--ux-danger);transform:scaleX(0);transform-origin:left;transition:transform .5s var(--ux-ease)}
        .u403-f.is-err::after{transform:scaleX(1)}
        .u403-f.is-shake{animation:u403-shake .45s cubic-bezier(.36,.07,.19,.97)}
        @keyframes u403-shake{15%{transform:translateX(-7px)}35%{transform:translateX(6px)}55%{transform:translateX(-4px)}75%{transform:translateX(2px)}}
        .u403-f label{position:absolute;left:15px;top:17px;font-size:14px;color:var(--ux-ink-3);transform-origin:left top;transition:transform .4s var(--ux-spring),color .2s;pointer-events:none}
        .u403-f.is-up label{transform:translateY(-11px) scale(.76);color:var(--ux-ink-2)}
        .u403-f.is-f label{color:var(--ux-accent)}
        .u403-f.is-err label{color:var(--ux-danger)}
        .u403-in{position:absolute;inset:0;width:100%;padding:22px 15px 6px;border:0;border-radius:14px;background:none;outline:none;font-size:14px;color:var(--ux-ink)}
        .u403-pw .u403-in{padding-right:48px}
        .u403-eye{position:absolute;right:8px;top:10px;width:34px;height:34px;display:grid;place-items:center;border:0;border-radius:9px;background:none;color:var(--ux-ink-3);transition:color .2s,background .2s}
        .u403-eye:hover{color:var(--ux-ink);background:var(--ux-surface-2)}
        .u403-eye svg{width:20px;height:20px;overflow:visible;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
        .u403-eye .lid{transform-origin:10px 10px;transform:scaleY(.1);transition:transform .45s var(--ux-spring)}
        .u403-eye .lash{opacity:1;transition:opacity .2s,transform .4s var(--ux-spring);transform-origin:10px 10px}
        .u403-eye[aria-pressed="true"] .lid{transform:none}
        .u403-eye[aria-pressed="true"] .lash{opacity:0;transform:translateY(-3px)}
        .u403-go{position:relative;display:grid;place-items:center;width:100%;height:48px;margin:14px auto 0;padding:0;border:0;border-radius:14px;background:var(--ux-accent);color:var(--ux-accent-ink);font-size:14.5px;font-weight:700;overflow:hidden;transition:width .55s var(--ux-spring),border-radius .45s var(--ux-ease),background .35s,color .35s,transform .4s var(--ux-spring)}
        .u403-go:hover{filter:brightness(1.06);transform:translateY(-1px)}
        .u403-go>*{grid-area:1/1;transition:opacity .2s,transform .4s var(--ux-spring)}
        .u403-go i{width:18px;height:18px;border-radius:50%;border:2px solid currentColor;border-right-color:transparent;opacity:0;transform:scale(.5);animation:u403-spin .7s linear infinite}
        .u403-go svg{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:2.6;stroke-linecap:round;stroke-linejoin:round;opacity:0;transform:scale(.5)}
        .u403-go svg path{stroke-dasharray:20;stroke-dashoffset:20;transition:stroke-dashoffset .4s var(--ux-ease) .1s}
        @keyframes u403-spin{to{rotate:360deg}}
        .u403-go.is-busy,.u403-go.is-ok{width:48px;border-radius:24px;cursor:default}
        .u403-go.is-busy span,.u403-go.is-ok span{opacity:0;transform:scale(.8)}
        .u403-go.is-busy i{opacity:1;transform:none}
        .u403-go.is-ok{background:var(--ux-mint);color:#0B0C12}
        .u403-go.is-ok svg{opacity:1;transform:none}
        .u403-go.is-ok svg path{stroke-dashoffset:0}
        .u228-auth{
          --cx:50%;--cy:18%;--co:0.45;
          position:relative;border-radius:26px;padding:1.5px;
          background:
            radial-gradient(300px circle at var(--cx) var(--cy), color-mix(in srgb,var(--ux-accent) calc(var(--co) * 90%),transparent), color-mix(in srgb,var(--ux-accent) calc(var(--co) * 28%),transparent) 42%, transparent 72%),
            color-mix(in srgb,var(--ux-ink) 16%, var(--ux-line-2));
          box-shadow:0 32px 96px -14px rgba(0,0,0,.92), 0 0 70px -18px var(--ux-accent-soft);
          transition:box-shadow .35s var(--ux-ease);
        }
        .u228-auth-in{
          position:relative;border-radius:24.5px;
          background:
            radial-gradient(340px circle at var(--cx) var(--cy), color-mix(in srgb,var(--ux-accent) calc(var(--co) * 14%),transparent), transparent 62%),
            color-mix(in srgb,var(--ux-surface) 94%, transparent);
          backdrop-filter:blur(24px);
          -webkit-backdrop-filter:blur(24px);
        }
        .u228-bg-img{opacity:.68;filter:brightness(.78) contrast(1.06) saturate(.95)}
        html.light .u228-bg-img{opacity:.36;filter:brightness(.95) contrast(.98) saturate(.88)}
        @media (prefers-reduced-motion:reduce){.u039-pill,.u039-tab,.u403-f,.u403-f label,.u403-go,.u228-auth{transition:none!important;animation:none!important}}
      `}</style>

      {/* Anh nen tuong poster phim: ham toi vua phai de thay ro poster ma khong choi */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/auth-backdrop.jpg"
          alt=""
          className="u228-bg-img size-full scale-[1.03] object-cover object-center"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(ellipse 68% 66% at 50% 50%, color-mix(in srgb, var(--canvas) 22%, transparent) 0%, color-mix(in srgb, var(--canvas) 56%, transparent) 62%, color-mix(in srgb, var(--canvas) 88%, transparent) 100%)",
          }}
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(to bottom, color-mix(in srgb, var(--canvas) 40%, transparent) 0%, transparent 25%, transparent 72%, color-mix(in srgb, var(--canvas) 62%, transparent) 100%)",
          }}
        />
      </div>

      {/* Vang sang vang am phia sau khung dang nhap giup khoi chinh noi bat hon */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-1/2 h-[440px] w-[520px] -translate-x-1/2 -translate-y-1/2 rounded-full opacity-35 blur-3xl"
        style={{ background: "radial-gradient(circle, var(--brand) 0%, transparent 68%)" }}
      />

      {/* Nut doi giao dien Sang/Toi */}
      <button
        type="button"
        onClick={toggleTheme}
        aria-label="Đổi giao diện sáng/tối"
        title={theme === "dark" ? "Chuyển chế độ sáng" : "Chuyển chế độ tối"}
        className="fixed right-4 top-4 z-20 inline-flex h-10 items-center gap-2 rounded-full border border-border bg-surface/85 px-3.5 text-xs font-medium text-fg shadow-md backdrop-blur-md transition hover:bg-surface-hover"
      >
        <span className="icon-when-dark">
          <SunIcon width={16} height={16} />
        </span>
        <span className="icon-when-light">
          <MoonIcon width={16} height={16} />
        </span>
        <span className="hidden sm:inline">{theme === "dark" ? "Chế độ sáng" : "Chế độ tối"}</span>
      </button>

      <div
        ref={cardRef}
        onPointerMove={handleCardPointerMove}
        onPointerLeave={handleCardPointerLeave}
        className="u228-auth relative z-10 w-full max-w-[420px]"
      >
      <div className="u228-auth-in p-6 sm:p-8">
        {/* Logo thuong hieu */}
        <div className="mb-6 flex flex-col items-center text-center">
          <span className="grid size-12 place-items-center rounded-2xl bg-brand text-brand-fg shadow-lg shadow-brand/25">
            <FilmReelIcon width={24} height={24} />
          </span>
          <h1 className="mt-3 text-xl font-extrabold uppercase tracking-[0.18em] text-fg">
            RapPhim
          </h1>
          <p className="mt-1 text-xs text-muted">
            Đăng nhập để đồng bộ Đang xem & Đã lưu, hoặc vào ngay với tư cách Khách.
          </p>
        </div>

        {/* Lucian #039 Sliding Pill Tabs */}
        <div className="u039-tabs mb-5" role="tablist" aria-label="Chọn hình thức truy cập">
          <span ref={pillRef} className="u039-pill" aria-hidden="true" />
          <button
            ref={loginTabRef}
            type="button"
            role="tab"
            aria-selected={tab === "login"}
            onClick={() => switchTab("login")}
            className="u039-tab"
          >
            Đăng nhập
          </button>
          <button
            ref={registerTabRef}
            type="button"
            role="tab"
            aria-selected={tab === "register"}
            onClick={() => switchTab("register")}
            className="u039-tab"
          >
            Đăng ký
          </button>
        </div>

        {/* Lucian #403 Floating-Label Form */}
        <form onSubmit={handleSubmit} noValidate>
          {tab === "register" && (
            <div
              key={`name-${shakeTick}`}
              className={`u403-f ${focusedField === "name" ? "is-f" : ""} ${
                focusedField === "name" || name ? "is-up" : ""
              } ${errorField === "name" ? "is-err is-shake" : ""}`}
            >
              <input
                id="auth-name"
                className="u403-in"
                type="text"
                maxLength={40}
                autoComplete="name"
                value={name}
                onFocus={() => setFocusedField("name")}
                onBlur={() => setFocusedField(null)}
                onChange={(e) => {
                  setName(e.target.value);
                  if (errorField === "name") setErrorField(null);
                }}
              />
              <label htmlFor="auth-name">Tên hiển thị (tuỳ chọn)</label>
            </div>
          )}

          <div
            key={`email-${shakeTick}`}
            className={`u403-f ${focusedField === "email" ? "is-f" : ""} ${
              focusedField === "email" || email ? "is-up" : ""
            } ${errorField === "email" ? "is-err is-shake" : ""}`}
          >
            <input
              id="auth-email"
              className="u403-in"
              type="email"
              autoComplete="email"
              spellCheck={false}
              value={email}
              onFocus={() => setFocusedField("email")}
              onBlur={() => setFocusedField(null)}
              onChange={(e) => {
                setEmail(e.target.value);
                if (errorField === "email") setErrorField(null);
              }}
            />
            <label htmlFor="auth-email">Email</label>
          </div>

          <div
            key={`pwd-${shakeTick}`}
            className={`u403-f u403-pw ${focusedField === "password" ? "is-f" : ""} ${
              focusedField === "password" || password ? "is-up" : ""
            } ${errorField === "password" ? "is-err is-shake" : ""}`}
          >
            <input
              id="auth-password"
              className="u403-in"
              type={showPassword ? "text" : "password"}
              autoComplete={tab === "login" ? "current-password" : "new-password"}
              value={password}
              onFocus={() => setFocusedField("password")}
              onBlur={() => setFocusedField(null)}
              onChange={(e) => {
                setPassword(e.target.value);
                if (errorField === "password") setErrorField(null);
              }}
            />
            <label htmlFor="auth-password">Mật khẩu</label>
            <button
              type="button"
              className="u403-eye"
              aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
              aria-pressed={showPassword}
              onClick={() => setShowPassword((prev) => !prev)}
            >
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <g className="lid">
                  <path d="M2 10s3-5.2 8-5.2S18 10 18 10s-3 5.2-8 5.2S2 10 2 10z" />
                  <circle cx="10" cy="10" r="2.4" />
                </g>
                <g className="lash">
                  <path d="M3 10.4c2 2.4 4.4 3.4 7 3.4s5-1 7-3.4M6 13l-1 1.6M10 14v1.8M14 13l1 1.6" />
                </g>
              </svg>
            </button>
          </div>

          {errorMsg && (
            <p role="alert" className="mt-2.5 px-1 text-xs font-medium text-red-400">
              {errorMsg}
            </p>
          )}

          <button
            type="submit"
            disabled={status !== "idle"}
            className={`u403-go ${status === "busy" ? "is-busy" : status === "ok" ? "is-ok" : ""}`}
          >
            <span>{tab === "login" ? "Đăng nhập" : "Tạo tài khoản & Vào xem"}</span>
            <i aria-hidden="true" />
            <svg viewBox="0 0 22 22" aria-hidden="true">
              <path d="M5.5 11.5l4 4L17 7.5" />
            </svg>
          </button>
        </form>

        {/* Phan tach & Nut vao ngay bang che do Khach */}
        <div className="my-5 flex items-center gap-3 text-[11px] uppercase tracking-widest text-muted">
          <span className="h-px flex-1 bg-border" />
          <span>Hoặc</span>
          <span className="h-px flex-1 bg-border" />
        </div>

        <button
          type="button"
          disabled={status !== "idle"}
          onClick={() => void handleGuest()}
          className="flex h-12 w-full items-center justify-center gap-2.5 rounded-2xl border border-brand/45 bg-brand/12 px-4 text-sm font-bold text-brand transition hover:bg-brand/20 disabled:opacity-60"
        >
          <ThinUserIcon width={18} height={18} />
          {status === "guest" ? "Đang vào chế độ Khách..." : "Tiếp tục với tư cách Khách"}
        </button>
        <p className="mt-2 text-center text-[11px] text-muted">
          Không cần mật khẩu · Dữ liệu Đang xem / Đã lưu giữ riêng trên trình duyệt này.
        </p>
      </div>
      </div>
    </div>
  );
}
