import type { ApiResponse, ProviderCode } from "@/lib/types";

/** Che do dieu khien phat trong phong xem chung. */
export type RoomControlMode = "host_only" | "everyone";

/** Thanh vien dang tham gia phong xem chung. */
export interface RoomMember {
  memberId: string;
  name: string;
  color: string;
  host: boolean;
  online: boolean;
}

/** Tin nhan tro chuyen trong phong xem chung. */
export interface RoomChatMessage {
  id: string;
  memberId: string;
  name: string;
  color: string;
  host: boolean;
  text: string;
  createdAtMs: number;
}

/** Thong tin cong khai cua phong (dung cho SSR va man hinh truoc khi vao phong). */
export interface RoomPublicInfo {
  roomId: string;
  hasPassword: boolean;
  movieSlug: string;
  provider: ProviderCode;
  movieName: string;
  posterUrl: string | null;
  serverIndex: number;
  episodeIndex: number;
  episodeName: string | null;
  controlMode: RoomControlMode;
  memberCount: number;
  createdAtMs: number;
}

/** Trang thai day du cua phong tai thoi diem chup. */
export interface RoomSnapshot {
  roomId: string;
  hasPassword: boolean;
  movieSlug: string;
  provider: ProviderCode;
  movieName: string;
  posterUrl: string | null;
  serverIndex: number;
  episodeIndex: number;
  episodeName: string | null;
  playing: boolean;
  positionSec: number;
  playbackRate: number;
  stateUpdatedAtMs: number;
  controlMode: RoomControlMode;
  hostMemberId: string;
  members: RoomMember[];
  messages: RoomChatMessage[];
  serverNowMs: number;
}

/** Ket qua tra ve khi tao phong hoac tham gia phong thanh cong. */
export interface RoomJoinResult {
  room: RoomSnapshot;
  memberId: string;
  host: boolean;
  token: string;
}

/** Su kien dong bo phat/tam dung/tua tu SSE. */
export interface RoomPlaybackEvent {
  playing: boolean;
  positionSec: number;
  playbackRate: number;
  stateUpdatedAtMs: number;
  actorId: string;
  actorName: string;
  action: "play" | "pause" | "seek";
}

/** Su kien doi server hoac chuyen tap tu SSE. */
export interface RoomEpisodeEvent {
  serverIndex: number;
  episodeIndex: number;
  episodeName: string | null;
  playing: boolean;
  positionSec: number;
  stateUpdatedAtMs: number;
  actorId: string;
  actorName: string;
}

/** Su kien doi phim moi trong phong tu SSE. */
export interface RoomMovieEvent {
  movieSlug: string;
  provider: ProviderCode;
  movieName: string;
  posterUrl: string | null;
  serverIndex: number;
  episodeIndex: number;
  episodeName: string | null;
  playing: boolean;
  positionSec: number;
  stateUpdatedAtMs: number;
  actorId: string;
  actorName: string;
}

/** Su kien cap nhat thanh vien / chu phong tu SSE. */
export interface RoomMembersEvent {
  hostMemberId: string;
  members: RoomMember[];
}

/** Su kien cap nhat cai dat phong tu SSE. */
export interface RoomSettingsEvent {
  controlMode: RoomControlMode;
  hasPassword: boolean;
}

/** Du lieu phien cua thanh vien duoc luu trong sessionStorage. */
export interface RoomSessionData {
  token: string;
  memberId: string;
  host: boolean;
  name?: string;
}

export interface CreateWatchRoomPayload {
  movieSlug: string;
  provider: ProviderCode;
  movieName: string;
  posterUrl?: string | null;
  serverIndex?: number;
  episodeIndex?: number;
  episodeName?: string | null;
  controlMode?: RoomControlMode;
  password?: string | null;
  hostName?: string;
  hostColor?: string;
}

export interface JoinWatchRoomPayload {
  name?: string;
  color?: string;
  password?: string | null;
}

export interface RoomPlaybackPayload {
  action: "play" | "pause" | "seek";
  positionSec: number;
  playbackRate?: number;
}

export interface RoomEpisodePayload {
  serverIndex: number;
  episodeIndex: number;
  episodeName?: string | null;
}

export interface RoomMoviePayload {
  movieSlug: string;
  provider: ProviderCode;
  movieName: string;
  posterUrl?: string | null;
  serverIndex?: number;
  episodeIndex?: number;
  episodeName?: string | null;
}

export interface RoomSettingsPayload {
  controlMode?: RoomControlMode;
  password?: string | null;
  clearPassword?: boolean;
}

/** Loi tra ve tu API phong xem chung kem ma trang thai va ma loi on dinh. */
export class RoomApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "RoomApiError";
  }

  get isNotFound() {
    return this.status === 404;
  }
}

/**
 * Tinh vi tri phat hien tai (tinh bang giay, >= 0) dua tren trang thai phong va
 * do lech dong ho giua may chu va trinh duyet (`serverNowMs - Date.now()`).
 */
export function computeLivePosition(
  state: {
    playing: boolean;
    positionSec: number;
    playbackRate: number;
    stateUpdatedAtMs: number;
  },
  clockOffsetMs = 0,
): number {
  const basePos = Number.isFinite(state.positionSec) ? Math.max(0, state.positionSec) : 0;
  if (!state.playing) {
    return basePos;
  }

  const rate =
    Number.isFinite(state.playbackRate) && state.playbackRate > 0 ? state.playbackRate : 1;
  const offset = Number.isFinite(clockOffsetMs) ? clockOffsetMs : 0;
  const elapsedSec =
    Number.isFinite(state.stateUpdatedAtMs) && state.stateUpdatedAtMs > 0
      ? Math.max(0, (Date.now() + offset - state.stateUpdatedAtMs) / 1000)
      : 0;

  return Math.max(0, basePos + elapsedSec * rate);
}

/** Khoa luu phien thanh vien theo ma phong trong sessionStorage. */
export function roomTokenStorageKey(roomId: string): string {
  return `rapphim:watch-room:${roomId}`;
}

/** Doc phien tham gia phong tu sessionStorage (an toan khi chay SSR hoac bi chan luu tru). */
export function readRoomSession(roomId: string): RoomSessionData | null {
  if (typeof window === "undefined" || !roomId) return null;
  try {
    const raw = window.sessionStorage.getItem(roomTokenStorageKey(roomId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<RoomSessionData> | null;
    if (
      !parsed ||
      typeof parsed.token !== "string" ||
      parsed.token.length === 0 ||
      typeof parsed.memberId !== "string" ||
      typeof parsed.host !== "boolean"
    ) {
      return null;
    }
    return {
      token: parsed.token,
      memberId: parsed.memberId,
      host: parsed.host,
      ...(typeof parsed.name === "string" ? { name: parsed.name } : {}),
    };
  } catch {
    return null;
  }
}

/** Luu phien tham gia phong vao sessionStorage. */
export function writeRoomSession(roomId: string, data: RoomSessionData): void {
  if (typeof window === "undefined" || !roomId) return;
  try {
    window.sessionStorage.setItem(roomTokenStorageKey(roomId), JSON.stringify(data));
  } catch {
    // Bo qua khi trinh duyet chan luu tru (che do rieng tu hoac day bo nho).
  }
}

/** Xoa phien tham gia phong khoi sessionStorage. */
export function clearRoomSession(roomId: string): void {
  if (typeof window === "undefined" || !roomId) return;
  try {
    window.sessionStorage.removeItem(roomTokenStorageKey(roomId));
  } catch {
    // Bo qua loi luu tru tren trinh duyet bi han che.
  }
}

async function parseRoomResponse<T>(response: Response): Promise<T> {
  const raw = await response.json().catch(() => null);
  const body = raw as
    | (ApiResponse<T> & { code?: string })
    | { success?: boolean; code?: string; message?: string }
    | null;

  if (!response.ok || body?.success === false) {
    const code =
      body && "code" in body && typeof body.code === "string" && body.code
        ? body.code
        : "UNKNOWN_ERROR";
    const message =
      body && "message" in body && typeof body.message === "string" && body.message
        ? body.message
        : `Yêu cầu phòng xem chung thất bại (HTTP ${response.status}).`;
    throw new RoomApiError(response.status, code, message);
  }

  return (body as ApiResponse<T> | null)?.data as T;
}

async function requestRoom<T>(url: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      cache: "no-store",
      headers: {
        Accept: "application/json",
        ...init.headers,
      },
    });
  } catch {
    throw new RoomApiError(
      503,
      "BACKEND_UNREACHABLE",
      "Không kết nối được tới máy chủ phòng xem chung.",
    );
  }

  return parseRoomResponse<T>(response);
}

function roomActionUrl(roomId: string, action: string): string {
  return `/api/rooms/${encodeURIComponent(roomId)}/${action}`;
}

/** Tao phong xem chung moi va tra ve thong tin phien cho chu phong. */
export function createWatchRoom(payload: CreateWatchRoomPayload): Promise<RoomJoinResult> {
  return requestRoom<RoomJoinResult>("/api/rooms", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
}

/** Lay thong tin cong khai cua phong qua proxy cung goc. */
export function fetchWatchRoomInfo(roomId: string): Promise<RoomPublicInfo> {
  return requestRoom<RoomPublicInfo>(`/api/rooms/${encodeURIComponent(roomId)}`, {
    method: "GET",
  });
}

/** Tham gia phong xem chung bang ten hien thi va mat khau (neu co). */
export function joinWatchRoom(
  roomId: string,
  payload: JoinWatchRoomPayload = {},
): Promise<RoomJoinResult> {
  return requestRoom<RoomJoinResult>(roomActionUrl(roomId, "join"), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
}

/** Gui lenh dong bo trang thai phat/tam dung/tua trong phong. */
export function sendRoomPlayback(
  roomId: string,
  token: string,
  payload: RoomPlaybackPayload,
): Promise<RoomSnapshot> {
  return requestRoom<RoomSnapshot>(roomActionUrl(roomId, "playback"), {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-room-token": token,
    },
    body: JSON.stringify(payload),
  });
}

/** Gui lenh doi server hoac chuyen tap phim cho ca phong. */
export function sendRoomEpisode(
  roomId: string,
  token: string,
  payload: RoomEpisodePayload,
): Promise<RoomSnapshot> {
  return requestRoom<RoomSnapshot>(roomActionUrl(roomId, "episode"), {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-room-token": token,
    },
    body: JSON.stringify(payload),
  });
}

/** Gui lenh doi phim moi cho ca phong xem chung. */
export function sendRoomMovie(
  roomId: string,
  token: string,
  payload: RoomMoviePayload,
): Promise<RoomSnapshot> {
  return requestRoom<RoomSnapshot>(roomActionUrl(roomId, "movie"), {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-room-token": token,
    },
    body: JSON.stringify(payload),
  });
}

/** Cap nhat quyen dieu khien hoac mat khau phong (chi chu phong). */
export function sendRoomSettings(
  roomId: string,
  token: string,
  payload: RoomSettingsPayload,
): Promise<RoomSnapshot> {
  return requestRoom<RoomSnapshot>(roomActionUrl(roomId, "settings"), {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-room-token": token,
    },
    body: JSON.stringify(payload),
  });
}

/** Gui tin nhan tro chuyen trong phong xem chung. */
export function sendRoomChat(
  roomId: string,
  token: string,
  text: string,
): Promise<RoomChatMessage | null> {
  return requestRoom<RoomChatMessage | null>(roomActionUrl(roomId, "chat"), {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-room-token": token,
    },
    body: JSON.stringify({ text }),
  });
}

/** Roi phong xem chung va giai phong ket noi thanh vien tren may chu. */
export async function leaveWatchRoom(
  roomId: string,
  token: string,
  options?: { keepalive?: boolean },
): Promise<void> {
  await requestRoom<unknown>(roomActionUrl(roomId, "leave"), {
    method: "POST",
    headers: { "x-room-token": token },
    ...(options?.keepalive ? { keepalive: true } : {}),
  });
}

/**
 * Lay thong tin cong khai cua phong phia server cho trang SSR /xem-chung/[roomId].
 * Tra ve null khi phong khong ton tai (404), nem RoomApiError khi backend loi.
 */
export async function fetchRoomPublicInfoServer(roomId: string): Promise<RoomPublicInfo | null> {
  if (typeof window !== "undefined") {
    throw new Error("fetchRoomPublicInfoServer chi duoc goi tren server.");
  }

  const base =
    process.env.API_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8080";
  const target = `${base}/api/v1/rooms/${encodeURIComponent(roomId)}`;

  let response: Response;
  try {
    response = await fetch(target, {
      method: "GET",
      cache: "no-store",
      headers: { Accept: "application/json" },
    });
  } catch {
    throw new RoomApiError(
      503,
      "BACKEND_UNREACHABLE",
      "Không kết nối được tới máy chủ phòng xem chung.",
    );
  }

  if (response.status === 404) {
    return null;
  }

  return parseRoomResponse<RoomPublicInfo>(response);
}
