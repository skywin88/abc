"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";

import { Thumb } from "@/components/movie/Thumb";
import {
  RoomMovieSearchModal,
  type RoomSuggestMovie,
} from "@/components/room/RoomMovieSearchModal";
import { CloseIcon, ThinSearchIcon, ThinWatchTogetherIcon } from "@/components/ui/icons";
import { MovieDescription } from "@/components/watch/MovieDescription";
import { WatchClient, type WatchRoomBridge } from "@/components/watch/WatchClient";
import { badgeLabel, getBestMovieImage, getFallbackMovieImage } from "@/lib/format";
import { avatarClass, initialOf, useProfile, type AvatarColorId } from "@/lib/profile";
import {
  clearRoomSession,
  computeLivePosition,
  fetchWatchRoomInfo,
  joinWatchRoom,
  leaveWatchRoom,
  readRoomSession,
  RoomApiError,
  sendRoomChat,
  sendRoomEpisode,
  sendRoomMovie,
  sendRoomPlayback,
  sendRoomSettings,
  writeRoomSession,
  type RoomChatMessage,
  type RoomControlMode,
  type RoomEpisodeEvent,
  type RoomMembersEvent,
  type RoomMovieEvent,
  type RoomPlaybackEvent,
  type RoomPublicInfo,
  type RoomSessionData,
  type RoomSettingsEvent,
  type RoomSnapshot,
} from "@/lib/room";
import type { MovieDetail, MovieSummary, ProviderCode } from "@/lib/types";

interface WatchRoomClientProps {
  roomId: string;
  initialPublicInfo: RoomPublicInfo;
  movie: MovieDetail;
  initialRelated?: MovieSummary[];
  children: ReactNode;
  cast?: ReactNode;
  related?: ReactNode;
}

type SyncCommand = { id: number; action: "play" | "pause" | "seek"; time: number };

function safeAvatarClass(color: string): string {
  return avatarClass(color as AvatarColorId);
}

function formatClock(ms: number): string {
  try {
    return new Date(ms).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

/**
 * Giao dien phong xem chung: xac thuc mat khau (neu co), ket noi SSE dong bo
 * phat/tam dung/tua/chuyen tap theo thoi gian thuc, va khung tro chuyen thanh vien.
 */
export function WatchRoomClient({
  roomId,
  initialPublicInfo,
  movie,
  initialRelated,
  children,
  cast,
  related,
}: WatchRoomClientProps) {
  const router = useRouter();
  const { profile, update: updateProfile } = useProfile();

  const [publicInfo, setPublicInfo] = useState<RoomPublicInfo>(initialPublicInfo);
  const [activeMovie, setActiveMovie] = useState<MovieDetail>(movie);
  const [activeRelated, setActiveRelated] = useState<MovieSummary[]>(initialRelated ?? []);
  const [session, setSession] = useState<RoomSessionData | null>(() => readRoomSession(roomId));
  const [snapshot, setSnapshot] = useState<RoomSnapshot | null>(null);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [roomExpired, setRoomExpired] = useState(false);

  // Trang thai man hinh nhap mat khau / ten hien thi khi chua co session hop le.
  const [displayName, setDisplayName] = useState("");
  const [passwordInput, setPasswordInput] = useState("");
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  // Trang thai dong bo player.
  const [syncCommand, setSyncCommand] = useState<SyncCommand | null>(null);
  const [initialStartAt, setInitialStartAt] = useState(0);
  const [isEmbedOnly, setIsEmbedOnly] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const noticeTimerRef = useRef<number | null>(null);

  // Chat & cai dat phong (chu phong).
  const [chatInput, setChatInput] = useState("");
  const [sendingChat, setSendingChat] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsMode, setSettingsMode] = useState<RoomControlMode>(initialPublicInfo.controlMode);
  const [settingsPassword, setSettingsPassword] = useState("");
  const [savingSettings, setSavingSettings] = useState(false);
  const [copiedKind, setCopiedKind] = useState<"code" | "link" | null>(null);
  const [searchModalOpen, setSearchModalOpen] = useState(false);
  const [switchingMovieKey, setSwitchingMovieKey] = useState<string | null>(null);
  const [pendingSwitchMovie, setPendingSwitchMovie] = useState<{
    slug: string;
    provider: ProviderCode;
    name: string;
    posterUrl: string | null;
  } | null>(null);

  const chatEndRef = useRef<HTMLDivElement>(null);
  const sessionRef = useRef<RoomSessionData | null>(session);
  const activeMovieRef = useRef<MovieDetail>(movie);
  const movieSyncSeqRef = useRef(0);
  const clockOffsetRef = useRef(0);
  const autoJoinedRef = useRef(false);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  useEffect(() => {
    activeMovieRef.current = activeMovie;
  }, [activeMovie]);

  useEffect(() => {
    clockOffsetRef.current = clockOffsetMs;
  }, [clockOffsetMs]);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    };
  }, []);

  const flashNotice = useCallback((text: string) => {
    setSyncNotice(text);
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => setSyncNotice(null), 2600);
  }, []);

  const syncRoomMovieDetail = useCallback(
    async (slug: string, provider: ProviderCode) => {
      if (
        activeMovieRef.current.slug === slug &&
        activeMovieRef.current.provider === provider
      ) {
        return;
      }

      const seq = ++movieSyncSeqRef.current;
      try {
        const response = await fetch(
          `/api/movies/${encodeURIComponent(slug)}?provider=${encodeURIComponent(provider)}`,
          {
            cache: "no-store",
            headers: { Accept: "application/json" },
          },
        );
        const payload = (await response.json().catch(() => null)) as {
          success?: boolean;
          message?: string;
          data?: { movie?: MovieDetail; related?: MovieSummary[] };
        } | null;

        if (seq !== movieSyncSeqRef.current) return;

        if (!response.ok || !payload?.success || !payload.data?.movie) {
          flashNotice(payload?.message ?? "Không tải được thông tin phim mới cho phòng.");
          return;
        }

        activeMovieRef.current = payload.data.movie;
        setActiveMovie(payload.data.movie);
        setActiveRelated(Array.isArray(payload.data.related) ? payload.data.related : []);
      } catch {
        if (seq === movieSyncSeqRef.current) {
          flashNotice("Không tải được thông tin phim mới cho phòng.");
        }
      }
    },
    [flashNotice],
  );

  const commitJoin = useCallback(
    (name: string, password: string | null) => {
      setJoining(true);
      setJoinError(null);
      return joinWatchRoom(roomId, {
        name,
        color: profile.color,
        password,
      })
        .then((result) => {
          const nextSession: RoomSessionData = {
            token: result.token,
            memberId: result.memberId,
            host: result.host,
            name,
          };
          writeRoomSession(roomId, nextSession);
          const offset = result.room.serverNowMs - Date.now();
          setClockOffsetMs(offset);
          setInitialStartAt(computeLivePosition(result.room, offset));
          setSnapshot(result.room);
          setSettingsMode(result.room.controlMode);
          setSession(nextSession);
          void syncRoomMovieDetail(result.room.movieSlug, result.room.provider);
        })
        .catch((err) => {
          if (err instanceof RoomApiError && err.isNotFound) {
            setRoomExpired(true);
            clearRoomSession(roomId);
            return;
          }
          setJoinError(err instanceof Error ? err.message : "Không thể vào phòng xem chung.");
        })
        .finally(() => setJoining(false));
    },
    [roomId, profile.color, syncRoomMovieDetail],
  );

  // Neu phong khong dat mat khau va chua co phien, tu dong tham gia bang ho so hien tai.
  useEffect(() => {
    if (session || publicInfo.hasPassword || autoJoinedRef.current || roomExpired) return;
    autoJoinedRef.current = true;
    const defaultName = (profile.name || "Khách").slice(0, 40);
    void commitJoin(defaultName, null);
  }, [session, publicInfo.hasPassword, roomExpired, profile.name, commitJoin]);

  // Ket noi SSE khi da co roomToken.
  useEffect(() => {
    if (!session || roomExpired) return;

    const url = `/api/rooms/${encodeURIComponent(roomId)}/events?token=${encodeURIComponent(
      session.token,
    )}`;
    const source = new EventSource(url);

    const onSnapshot = (evt: MessageEvent<string>) => {
      try {
        const data = JSON.parse(evt.data) as RoomSnapshot;
        const offset = data.serverNowMs - Date.now();
        setClockOffsetMs(offset);
        const livePos = computeLivePosition(data, offset);
        setInitialStartAt(livePos);
        setSnapshot(data);
        setSettingsMode(data.controlMode);
        setSyncCommand({
          id: Date.now(),
          action: data.playing ? "play" : "pause",
          time: livePos,
        });
        void syncRoomMovieDetail(data.movieSlug, data.provider);
      } catch {
        // Bo qua goi tin loi dinh dang.
      }
    };

    const onMembers = (evt: MessageEvent<string>) => {
      try {
        const data = JSON.parse(evt.data) as RoomMembersEvent;
        setSnapshot((prev) =>
          prev
            ? {
                ...prev,
                hostMemberId: data.hostMemberId,
                members: data.members,
              }
            : prev,
        );
        const current = sessionRef.current;
        if (current) {
          const nextHost = data.hostMemberId === current.memberId;
          if (nextHost !== current.host) {
            const updated = { ...current, host: nextHost };
            writeRoomSession(roomId, updated);
            setSession(updated);
          }
        }
      } catch {
        // Bo qua goi tin loi dinh dang.
      }
    };

    const onPlayback = (evt: MessageEvent<string>) => {
      try {
        const data = JSON.parse(evt.data) as RoomPlaybackEvent;
        setSnapshot((prev) =>
          prev
            ? {
                ...prev,
                playing: data.playing,
                positionSec: data.positionSec,
                playbackRate: data.playbackRate,
                stateUpdatedAtMs: data.stateUpdatedAtMs,
              }
            : prev,
        );
        if (data.actorId !== sessionRef.current?.memberId) {
          const targetTime = computeLivePosition(data, clockOffsetRef.current);
          setSyncCommand({
            id: Date.now(),
            action: data.action === "seek" ? (data.playing ? "play" : "pause") : data.action,
            time: targetTime,
          });
          const label =
            data.action === "play"
              ? "đã phát"
              : data.action === "pause"
                ? "đã tạm dừng"
                : "đã tua video";
          flashNotice(`${data.actorName} ${label}`);
        }
      } catch {
        // Bo qua goi tin loi dinh dang.
      }
    };

    const onEpisode = (evt: MessageEvent<string>) => {
      try {
        const data = JSON.parse(evt.data) as RoomEpisodeEvent;
        setInitialStartAt(0);
        setSnapshot((prev) =>
          prev
            ? {
                ...prev,
                serverIndex: data.serverIndex,
                episodeIndex: data.episodeIndex,
                episodeName: data.episodeName,
                playing: data.playing,
                positionSec: data.positionSec,
                stateUpdatedAtMs: data.stateUpdatedAtMs,
              }
            : prev,
        );
        setSyncCommand({
          id: Date.now(),
          action: data.playing ? "play" : "pause",
          time: data.positionSec,
        });
        if (data.actorId !== sessionRef.current?.memberId) {
          flashNotice(
            `${data.actorName} đã chuyển sang ${data.episodeName || `tập ${data.episodeIndex + 1}`}`,
          );
        }
      } catch {
        // Bo qua goi tin loi dinh dang.
      }
    };

    const onMovie = (evt: MessageEvent<string>) => {
      try {
        const data = JSON.parse(evt.data) as RoomMovieEvent;
        setInitialStartAt(0);
        setSnapshot((prev) =>
          prev
            ? {
                ...prev,
                movieSlug: data.movieSlug,
                provider: data.provider,
                movieName: data.movieName,
                posterUrl: data.posterUrl,
                serverIndex: data.serverIndex,
                episodeIndex: data.episodeIndex,
                episodeName: data.episodeName,
                playing: data.playing,
                positionSec: data.positionSec,
                stateUpdatedAtMs: data.stateUpdatedAtMs,
              }
            : prev,
        );
        setPublicInfo((prev) => ({
          ...prev,
          movieSlug: data.movieSlug,
          provider: data.provider,
          movieName: data.movieName,
          posterUrl: data.posterUrl,
          serverIndex: data.serverIndex,
          episodeIndex: data.episodeIndex,
          episodeName: data.episodeName,
        }));
        setSyncCommand({
          id: Date.now(),
          action: data.playing ? "play" : "pause",
          time: data.positionSec,
        });
        void syncRoomMovieDetail(data.movieSlug, data.provider);
        flashNotice(`${data.actorName} đã đổi sang phim ${data.movieName}`);
      } catch {
        // Bo qua goi tin loi dinh dang.
      }
    };

    const onSettings = (evt: MessageEvent<string>) => {
      try {
        const data = JSON.parse(evt.data) as RoomSettingsEvent;
        setSnapshot((prev) =>
          prev
            ? {
                ...prev,
                controlMode: data.controlMode,
                hasPassword: data.hasPassword,
              }
            : prev,
        );
        setSettingsMode(data.controlMode);
        flashNotice(
          data.controlMode === "everyone"
            ? "Phòng đã bật quyền điều khiển cho mọi người."
            : "Phòng đã chuyển về chỉ chủ phòng điều khiển.",
        );
      } catch {
        // Bo qua goi tin loi dinh dang.
      }
    };

    const onChat = (evt: MessageEvent<string>) => {
      try {
        const msg = JSON.parse(evt.data) as RoomChatMessage;
        setSnapshot((prev) => {
          if (!prev) return prev;
          if (prev.messages.some((item) => item.id === msg.id)) return prev;
          const next = [...prev.messages, msg].slice(-50);
          return { ...prev, messages: next };
        });
      } catch {
        // Bo qua goi tin loi dinh dang.
      }
    };

    const onError = () => {
      // Kiem tra lai trang thai phong: neu phong khong con hoac token bi tu choi (CLOSED), dua ve cong vao phong.
      const closed = source.readyState === EventSource.CLOSED;
      void fetchWatchRoomInfo(roomId)
        .then((info) => {
          setPublicInfo(info);
          if (closed) {
            source.close();
            clearRoomSession(roomId);
            setSession(null);
            setJoinError("Phiên phòng không hợp lệ hoặc đã hết hạn, vui lòng vào lại.");
          }
        })
        .catch((err) => {
          if (err instanceof RoomApiError && err.isNotFound) {
            source.close();
            clearRoomSession(roomId);
            setSession(null);
            setRoomExpired(true);
          }
        });
    };

    source.addEventListener("snapshot", onSnapshot as EventListener);
    source.addEventListener("members", onMembers as EventListener);
    source.addEventListener("playback", onPlayback as EventListener);
    source.addEventListener("episode", onEpisode as EventListener);
    source.addEventListener("movie", onMovie as EventListener);
    source.addEventListener("settings", onSettings as EventListener);
    source.addEventListener("chat", onChat as EventListener);
    source.addEventListener("error", onError);

    return () => {
      source.removeEventListener("snapshot", onSnapshot as EventListener);
      source.removeEventListener("members", onMembers as EventListener);
      source.removeEventListener("playback", onPlayback as EventListener);
      source.removeEventListener("episode", onEpisode as EventListener);
      source.removeEventListener("movie", onMovie as EventListener);
      source.removeEventListener("settings", onSettings as EventListener);
      source.removeEventListener("chat", onChat as EventListener);
      source.removeEventListener("error", onError);
      source.close();
    };
  }, [roomId, session, roomExpired, flashNotice, syncRoomMovieDetail]);

  // Tu cuon xuong tin nhan moi nhat.
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [snapshot?.messages.length]);

  const isHost = Boolean(
    session && (snapshot ? snapshot.hostMemberId === session.memberId : session.host),
  );
  const controlMode = snapshot?.controlMode ?? publicInfo.controlMode;
  const canControl = Boolean(session && (isHost || controlMode === "everyone"));

  const handleRoomFailure = useCallback(
    (err: unknown) => {
      if (err instanceof RoomApiError) {
        if (err.isNotFound) {
          clearRoomSession(roomId);
          setSession(null);
          setRoomExpired(true);
          return;
        }
        if (err.code === "ROOM_TOKEN_INVALID" || err.status === 401) {
          clearRoomSession(roomId);
          setSession(null);
          setJoinError("Phiên phòng đã hết hạn, vui lòng vào lại.");
          return;
        }
        flashNotice(err.message);
      }
    },
    [roomId, flashNotice],
  );

  const handleSyncAction = useCallback(
    (action: "play" | "pause" | "seek", time: number) => {
      const current = sessionRef.current;
      if (!current) return;
      void sendRoomPlayback(roomId, current.token, {
        action,
        positionSec: Math.max(0, time),
      }).catch(handleRoomFailure);
    },
    [roomId, handleRoomFailure],
  );

  const handleSelectEpisode = useCallback(
    (serverIndex: number, episodeIndex: number, episodeName: string | null) => {
      const current = sessionRef.current;
      if (!current) return;
      setInitialStartAt(0);
      setSnapshot((prev) =>
        prev
          ? {
              ...prev,
              serverIndex,
              episodeIndex,
              episodeName: episodeName ?? prev.episodeName,
              positionSec: 0,
              playing: true,
            }
          : prev,
      );
      void sendRoomEpisode(roomId, current.token, {
        serverIndex,
        episodeIndex,
        episodeName,
      })
        .then((next) => setSnapshot(next))
        .catch(handleRoomFailure);
    },
    [roomId, handleRoomFailure],
  );

  const handleLeave = useCallback(async () => {
    const current = sessionRef.current;
    if (current) {
      await leaveWatchRoom(roomId, current.token).catch(() => undefined);
    }
    clearRoomSession(roomId);
    router.push("/xem-chung");
  }, [roomId, router]);

  const copyText = useCallback((kind: "code" | "link", value: string) => {
    if (typeof navigator === "undefined" || !navigator.clipboard) return;
    void navigator.clipboard.writeText(value).then(() => {
      setCopiedKind(kind);
      window.setTimeout(() => setCopiedKind(null), 1800);
    });
  }, []);

  async function handleJoinSubmit(event: FormEvent) {
    event.preventDefault();
    if (joining) return;
    const cleanName = (displayName.trim() || profile.name || "Khách").slice(0, 40);
    if (displayName.trim() && displayName.trim() !== profile.name) {
      updateProfile({ name: displayName.trim() });
    }
    await commitJoin(cleanName, passwordInput || null);
  }

  const handleSendChat = useCallback(
    async (event: FormEvent) => {
      event.preventDefault();
      const text = chatInput.trim();
      const current = sessionRef.current;
      if (!text || !current || sendingChat) return;
      setSendingChat(true);
      setChatInput("");
      try {
        const created = await sendRoomChat(roomId, current.token, text);
        if (created) {
          setSnapshot((prev) => {
            if (!prev || prev.messages.some((m) => m.id === created.id)) return prev;
            return { ...prev, messages: [...prev.messages, created].slice(-50) };
          });
        }
      } catch (err) {
        setChatInput(text);
        handleRoomFailure(err);
      } finally {
        setSendingChat(false);
      }
    },
    [chatInput, sendingChat, roomId, handleRoomFailure],
  );

  const handleSaveSettings = useCallback(
    async (clearPassword = false) => {
      const current = sessionRef.current;
      if (!current || !isHost || savingSettings) return;
      setSavingSettings(true);
      try {
        const next = await sendRoomSettings(roomId, current.token, {
          controlMode: settingsMode,
          ...(clearPassword
            ? { clearPassword: true }
            : settingsPassword.trim()
              ? { password: settingsPassword.trim() }
              : {}),
        });
        setSnapshot(next);
        setSettingsPassword("");
        setSettingsOpen(false);
        flashNotice("Đã cập nhật cài đặt phòng.");
      } catch (err) {
        handleRoomFailure(err);
      } finally {
        setSavingSettings(false);
      }
    },
    [
      isHost,
      savingSettings,
      roomId,
      settingsMode,
      settingsPassword,
      flashNotice,
      handleRoomFailure,
    ],
  );

  const handleSwitchRoomMovie = useCallback(
    async (target: {
      slug: string;
      provider: ProviderCode;
      name: string;
      posterUrl: string | null;
    }) => {
      const current = sessionRef.current;
      if (!current || switchingMovieKey) return;
      if (!canControl) {
        flashNotice("Chỉ chủ phòng mới có quyền đổi phim.");
        return;
      }

      const key = `${target.provider}:${target.slug}`;
      setSwitchingMovieKey(key);
      try {
        const next = await sendRoomMovie(roomId, current.token, {
          movieSlug: target.slug,
          provider: target.provider,
          movieName: target.name,
          posterUrl: target.posterUrl,
          serverIndex: 0,
          episodeIndex: 0,
          episodeName: null,
        });
        setInitialStartAt(0);
        setSnapshot(next);
        setPublicInfo((prev) => ({
          ...prev,
          movieSlug: next.movieSlug,
          provider: next.provider,
          movieName: next.movieName,
          posterUrl: next.posterUrl,
          serverIndex: next.serverIndex,
          episodeIndex: next.episodeIndex,
          episodeName: next.episodeName,
        }));
        await syncRoomMovieDetail(next.movieSlug, next.provider);
        setSearchModalOpen(false);
        setPendingSwitchMovie(null);
        flashNotice(`Đã đổi sang phim ${next.movieName}`);
      } catch (err) {
        handleRoomFailure(err);
      } finally {
        setSwitchingMovieKey(null);
      }
    },
    [roomId, canControl, switchingMovieKey, flashNotice, syncRoomMovieDetail, handleRoomFailure],
  );

  const handleSelectSearchMovie = useCallback(
    (item: RoomSuggestMovie) => {
      void handleSwitchRoomMovie({
        slug: item.slug,
        provider: item.provider,
        name: item.name,
        posterUrl: item.posterUrl ?? item.thumbUrl,
      });
    },
    [handleSwitchRoomMovie],
  );

  const handleCloseSearchModal = useCallback(() => {
    if (!switchingMovieKey) {
      setSearchModalOpen(false);
    }
  }, [switchingMovieKey]);

  useEffect(() => {
    if (!pendingSwitchMovie) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !switchingMovieKey) {
        setPendingSwitchMovie(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [pendingSwitchMovie, switchingMovieKey]);

  const activeServerIndex = snapshot?.serverIndex ?? publicInfo.serverIndex;
  const activeEpisodeIndex = snapshot?.episodeIndex ?? publicInfo.episodeIndex;

  const roomBanner = useMemo(
    () => (
      <div className="mb-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-surface/80 px-4 py-2.5 backdrop-blur-md">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-brand/15 px-3 py-1 text-xs font-bold text-brand">
              <ThinWatchTogetherIcon width={15} height={15} />
              Phòng {roomId}
            </span>
            <button
              type="button"
              onClick={() => copyText("code", roomId)}
              className="rounded-full border border-border bg-chip px-3 py-1 text-xs font-medium text-fg transition hover:bg-chip-hover"
            >
              {copiedKind === "code" ? "Đã chép mã" : "Chép mã"}
            </button>
            <button
              type="button"
              onClick={() =>
                copyText(
                  "link",
                  typeof window !== "undefined" ? `${window.location.origin}/xem-chung/${roomId}` : roomId,
                )
              }
              className="rounded-full border border-border bg-chip px-3 py-1 text-xs font-medium text-fg transition hover:bg-chip-hover"
            >
              {copiedKind === "link" ? "Đã chép link" : "Chép link mời"}
            </button>
            <span className="rounded-full border border-border px-2.5 py-0.5 text-[11px] text-muted">
              {(snapshot?.hasPassword ?? publicInfo.hasPassword) ? "Có mật khẩu" : "Công khai"}
            </span>
            <span className="rounded-full border border-border px-2.5 py-0.5 text-[11px] text-muted">
              {controlMode === "everyone" ? "Mọi người điều khiển" : "Chỉ chủ phòng điều khiển"}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!canControl}
              onClick={() => setSearchModalOpen(true)}
              title={
                canControl
                  ? "Tìm và đổi phim mới cho cả phòng"
                  : "Chỉ chủ phòng mới có quyền đổi phim"
              }
              className="inline-flex items-center gap-1.5 rounded-full border border-border bg-chip px-3 py-1 text-xs font-medium text-fg transition hover:border-brand/40 hover:bg-chip-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              <ThinSearchIcon width={14} height={14} />
              Tìm phim mới
            </button>
            {!canControl && (
              <span className="text-[11px] text-muted">Chỉ chủ phòng đổi phim</span>
            )}
            {isHost && (
              <button
                type="button"
                onClick={() => setSettingsOpen((open) => !open)}
                className="rounded-full border border-border bg-chip px-3 py-1 text-xs font-medium text-fg transition hover:border-brand/40 hover:bg-chip-hover"
              >
                Cài đặt phòng
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleLeave()}
              className="rounded-full border border-red-500/40 bg-red-500/10 px-3 py-1 text-xs font-medium text-red-400 transition hover:bg-red-500/20"
            >
              Rời phòng
            </button>
          </div>
        </div>

        {settingsOpen && isHost && (
          <div className="rounded-2xl border border-border bg-surface/90 p-4 text-xs">
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <p className="mb-1 font-semibold text-fg">Quyền điều khiển & chọn tập</p>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSettingsMode("host_only")}
                    className={`rounded-full border px-3 py-1 ${
                      settingsMode === "host_only"
                        ? "border-brand bg-brand font-semibold text-brand-fg"
                        : "border-border bg-chip text-fg"
                    }`}
                  >
                    Chỉ chủ phòng
                  </button>
                  <button
                    type="button"
                    onClick={() => setSettingsMode("everyone")}
                    className={`rounded-full border px-3 py-1 ${
                      settingsMode === "everyone"
                        ? "border-brand bg-brand font-semibold text-brand-fg"
                        : "border-border bg-chip text-fg"
                    }`}
                  >
                    Mọi người
                  </button>
                </div>
              </div>

              <div className="min-w-[200px] flex-1">
                <label htmlFor="room-settings-pwd" className="mb-1 block font-semibold text-fg">
                  Đặt / đổi mật khẩu mới
                </label>
                <input
                  id="room-settings-pwd"
                  type="password"
                  maxLength={64}
                  value={settingsPassword}
                  onChange={(e) => setSettingsPassword(e.target.value)}
                  placeholder="Để trống nếu giữ mật khẩu cũ..."
                  className="h-8 w-full rounded-xl border border-border bg-bg/70 px-3 text-xs text-fg outline-none focus:border-brand"
                />
              </div>

              <div className="flex gap-2">
                {(snapshot?.hasPassword ?? publicInfo.hasPassword) && (
                  <button
                    type="button"
                    disabled={savingSettings}
                    onClick={() => void handleSaveSettings(true)}
                    className="h-8 rounded-full border border-border bg-chip px-3 font-medium text-fg hover:bg-chip-hover"
                  >
                    Xoá mật khẩu
                  </button>
                )}
                <button
                  type="button"
                  disabled={savingSettings}
                  onClick={() => void handleSaveSettings(false)}
                  className="h-8 rounded-full bg-brand px-4 font-bold text-brand-fg hover:opacity-90"
                >
                  {savingSettings ? "Đang lưu..." : "Lưu"}
                </button>
              </div>
            </div>
          </div>
        )}

        {isEmbedOnly && (
          <p className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2 text-xs text-amber-200">
            Máy chủ hiện tại phát qua khung nhúng nên không tự đồng bộ tua/dừng — cả phòng vẫn đồng bộ được chọn tập và trò chuyện.
          </p>
        )}

        {syncNotice && (
          <p className="rounded-xl border border-brand/30 bg-brand/10 px-4 py-1.5 text-xs text-fg">
            {syncNotice}
          </p>
        )}
      </div>
    ),
    [
      roomId,
      copiedKind,
      copyText,
      snapshot?.hasPassword,
      publicInfo.hasPassword,
      controlMode,
      canControl,
      isHost,
      handleLeave,
      settingsOpen,
      settingsMode,
      settingsPassword,
      savingSettings,
      handleSaveSettings,
      isEmbedOnly,
      syncNotice,
    ],
  );

  const roomPanel = useMemo(
    () => (
      <div className="rounded-2xl border border-border bg-surface/70 backdrop-blur-md">
        <div className="border-b border-border px-4 py-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-fg">
              Phòng xem chung
              <span className="ml-2 font-normal text-muted">
                {snapshot?.members.length ?? publicInfo.memberCount} thành viên
              </span>
            </h2>
            <span className="text-[11px] font-semibold text-brand">#{roomId}</span>
          </div>

          {snapshot && snapshot.members.length > 0 && (
            <ul className="mt-2.5 flex flex-wrap gap-1.5">
              {snapshot.members.map((member) => (
                <li
                  key={member.memberId}
                  className="inline-flex items-center gap-1.5 rounded-full border border-border bg-chip px-2 py-0.5 text-[11px] text-fg"
                >
                  <span
                    className={`grid size-4 place-items-center rounded-full text-[9px] font-bold ${safeAvatarClass(member.color)}`}
                  >
                    {initialOf(member.name)}
                  </span>
                  <span className="max-w-[110px] truncate">{member.name}</span>
                  {member.host && (
                    <span className="rounded bg-brand/20 px-1 text-[9px] font-bold text-brand">
                      Chủ
                    </span>
                  )}
                  <span
                    title={member.online ? "Đang trực tuyến" : "Mất kết nối"}
                    className={`size-1.5 rounded-full ${
                      member.online ? "bg-emerald-400" : "bg-muted/50"
                    }`}
                  />
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex h-64 flex-col">
          <div className="flex-1 space-y-2 overflow-y-auto px-4 py-3 text-xs">
            {!snapshot || snapshot.messages.length === 0 ? (
              <p className="py-8 text-center text-muted">
                Chưa có tin nhắn nào. Hãy gửi lời chào cả phòng!
              </p>
            ) : (
              snapshot.messages.map((msg) => (
                <div key={msg.id} className="flex items-start gap-2">
                  <span
                    className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full text-[10px] font-bold ${safeAvatarClass(msg.color)}`}
                  >
                    {initialOf(msg.name)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-1.5">
                      <span className="font-semibold text-fg">{msg.name}</span>
                      {msg.host && (
                        <span className="text-[10px] font-bold text-brand">Chủ phòng</span>
                      )}
                      <span className="text-[10px] text-muted">{formatClock(msg.createdAtMs)}</span>
                    </div>
                    <p className="break-words text-fg/90">{msg.text}</p>
                  </div>
                </div>
              ))
            )}
            <div ref={chatEndRef} />
          </div>

          <form onSubmit={handleSendChat} className="flex gap-2 border-t border-border p-3">
            <input
              type="text"
              maxLength={300}
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Nhắn tin với cả phòng..."
              className="h-9 min-w-0 flex-1 rounded-xl border border-border bg-bg/70 px-3 text-xs text-fg outline-none transition focus:border-brand"
            />
            <button
              type="submit"
              disabled={!chatInput.trim() || sendingChat}
              className="h-9 shrink-0 rounded-xl bg-brand px-3.5 text-xs font-bold text-brand-fg transition hover:opacity-90 disabled:opacity-50"
            >
              Gửi
            </button>
          </form>
        </div>
      </div>
    ),
    [snapshot, publicInfo.memberCount, roomId, chatInput, sendingChat, handleSendChat],
  );

  const roomRecommended = useMemo(() => {
    if (activeRelated.length === 0) return null;
    return (
      <section className="mt-6 rounded-2xl border border-border bg-surface/70 p-4 backdrop-blur-md">
        <div className="mb-3.5 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold text-fg">Phim đề xuất</h2>
          <span className="text-[11px] text-muted">
            {canControl ? "Chọn để đổi phim cùng cả phòng" : "Chỉ chủ phòng mới đổi được phim"}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {activeRelated.map((item) => {
            const badge = badgeLabel(item);
            return (
              <button
                key={`${item.provider}:${item.slug}`}
                type="button"
                onClick={() => {
                  if (!canControl) {
                    flashNotice("Chỉ chủ phòng mới có quyền đổi phim.");
                    return;
                  }
                  setPendingSwitchMovie({
                    slug: item.slug,
                    provider: item.provider,
                    name: item.name,
                    posterUrl: item.posterUrl ?? item.thumbUrl,
                  });
                }}
                className="group rounded-xl border border-border/80 bg-chip/50 p-2 text-left transition hover:border-brand/50 hover:bg-chip-hover"
              >
                <div className="relative aspect-[2/3] w-full overflow-hidden rounded-lg bg-surface">
                  <Thumb
                    src={getBestMovieImage(item, "portrait")}
                    fallbackSrc={getFallbackMovieImage(item, "portrait")}
                    alt={item.name}
                    sizes="(max-width: 640px) 45vw, 180px"
                    objectPosition="top"
                    expectedAspect="portrait"
                    className="transition-transform duration-300 group-hover:scale-[1.04]"
                  />
                  {badge && (
                    <span className="pointer-events-none absolute bottom-1.5 right-1.5 rounded bg-black/80 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                      {badge}
                    </span>
                  )}
                </div>
                <p className="line-clamp-2-title mt-2 text-xs font-semibold leading-4 text-fg transition group-hover:text-brand">
                  {item.name}
                </p>
                {item.year && <p className="mt-0.5 text-[11px] text-muted">Năm {item.year}</p>}
              </button>
            );
          })}
        </div>
      </section>
    );
  }, [activeRelated, canControl, flashNotice]);

  const roomMode = useMemo<WatchRoomBridge>(
    () => ({
      roomId,
      serverIndex: activeServerIndex,
      episodeIndex: activeEpisodeIndex,
      canControl,
      initialStartAt,
      syncCommand,
      onSyncAction: handleSyncAction,
      onSelectEpisode: handleSelectEpisode,
      roomBanner,
      roomPanel,
      roomRecommended,
      onPlaybackModeChange: setIsEmbedOnly,
    }),
    [
      roomId,
      activeServerIndex,
      activeEpisodeIndex,
      canControl,
      initialStartAt,
      syncCommand,
      handleSyncAction,
      handleSelectEpisode,
      roomBanner,
      roomPanel,
      roomRecommended,
    ],
  );

  if (roomExpired) {
    return (
      <div className="px-5 py-20 text-center sm:px-8">
        <div className="mx-auto max-w-md rounded-2xl border border-border bg-surface/80 p-6">
          <h1 className="text-lg font-bold text-fg">Phòng {roomId} đã đóng hoặc hết hạn</h1>
          <p className="mt-2 text-sm text-muted">
            Phòng xem chung tự động đóng sau 2 giờ không có hoạt động.
          </p>
          <Link
            href="/xem-chung"
            className="mt-5 inline-flex h-10 items-center rounded-full bg-brand px-5 text-sm font-bold text-brand-fg"
          >
            Quay lại Xem chung
          </Link>
        </div>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="px-5 py-20 sm:px-8">
        <form
          onSubmit={handleJoinSubmit}
          className="mx-auto max-w-md rounded-2xl border border-border bg-surface/85 p-6 shadow-xl"
        >
          <div className="flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-xl bg-brand/15 text-brand">
              <ThinWatchTogetherIcon width={20} height={20} />
            </span>
            <div>
              <h1 className="text-base font-bold text-fg">Tham gia phòng {roomId}</h1>
              <p className="line-clamp-1 text-xs text-muted">{publicInfo.movieName}</p>
            </div>
          </div>

          <div className="mt-5 space-y-3.5">
            <div>
              <label htmlFor="join-room-name" className="block text-xs font-semibold text-fg">
                Tên hiển thị
              </label>
              <input
                id="join-room-name"
                type="text"
                maxLength={40}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder={profile.name || "Khách"}
                className="mt-1.5 h-10 w-full rounded-xl border border-border bg-bg/70 px-3 text-sm text-fg outline-none focus:border-brand"
              />
            </div>

            {publicInfo.hasPassword && (
              <div>
                <label htmlFor="join-room-pwd" className="block text-xs font-semibold text-fg">
                  Mật khẩu phòng
                </label>
                <input
                  id="join-room-pwd"
                  type="password"
                  maxLength={64}
                  required
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="Nhập mật khẩu để vào phòng..."
                  className="mt-1.5 h-10 w-full rounded-xl border border-border bg-bg/70 px-3 text-sm text-fg outline-none focus:border-brand"
                />
              </div>
            )}

            {joinError && (
              <p className="rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-400">
                {joinError}
              </p>
            )}
          </div>

          <div className="mt-5 flex items-center justify-between gap-2">
            <Link
              href="/xem-chung"
              className="text-xs font-medium text-muted hover:text-fg"
            >
              ← Chọn phòng khác
            </Link>
            <button
              type="submit"
              disabled={joining}
              className="h-10 rounded-full bg-brand px-5 text-xs font-bold text-brand-fg transition hover:opacity-90 disabled:opacity-60"
            >
              {joining ? "Đang vào phòng..." : "Vào phòng"}
            </button>
          </div>
        </form>
      </div>
    );
  }

  return (
    <>
      <WatchClient
        key={`${activeMovie.provider}:${activeMovie.slug}`}
        movie={activeMovie}
        cast={cast}
        related={related}
        roomMode={roomMode}
      >
        {activeMovie.slug === movie.slug && activeMovie.provider === movie.provider ? (
          children
        ) : (
          <MovieDescription movie={activeMovie} />
        )}
      </WatchClient>

      <RoomMovieSearchModal
        open={searchModalOpen}
        switchingKey={switchingMovieKey}
        onClose={handleCloseSearchModal}
        onSelect={handleSelectSearchMovie}
      />

      {pendingSwitchMovie && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Xác nhận đổi phim"
          className="fixed inset-0 z-50 grid place-items-center p-4"
        >
          <button
            type="button"
            aria-label="Đóng"
            disabled={Boolean(switchingMovieKey)}
            onClick={() => setPendingSwitchMovie(null)}
            className="fixed inset-0 bg-black/75 backdrop-blur-sm"
          />
          <div className="relative z-10 w-full max-w-sm rounded-2xl border border-border bg-surface p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-base font-bold text-fg">Đổi phim cho cả phòng</h2>
              <button
                type="button"
                disabled={Boolean(switchingMovieKey)}
                onClick={() => setPendingSwitchMovie(null)}
                aria-label="Đóng"
                className="grid size-8 place-items-center rounded-full text-muted transition hover:bg-surface-hover hover:text-fg disabled:opacity-50"
              >
                <CloseIcon width={17} height={17} />
              </button>
            </div>

            <p className="mt-2 text-sm text-fg/90">
              Đổi sang xem <span className="font-semibold text-fg">{pendingSwitchMovie.name}</span>{" "}
              cùng cả phòng?
            </p>
            <p className="mt-1 text-xs text-muted">
              Trình phát của tất cả thành viên sẽ chuyển sang bộ phim này từ tập đầu tiên.
            </p>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={Boolean(switchingMovieKey)}
                onClick={() => setPendingSwitchMovie(null)}
                className="h-9 rounded-full border border-border bg-chip px-4 text-xs font-medium text-fg transition hover:bg-chip-hover disabled:opacity-50"
              >
                Huỷ
              </button>
              <button
                type="button"
                disabled={Boolean(switchingMovieKey)}
                onClick={() => void handleSwitchRoomMovie(pendingSwitchMovie)}
                className="h-9 rounded-full bg-brand px-5 text-xs font-bold text-brand-fg transition hover:opacity-90 disabled:opacity-60"
              >
                {switchingMovieKey ? "Đang đổi..." : "Đổi phim"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
