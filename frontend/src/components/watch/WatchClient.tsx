"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { PlacementSlot } from "@/components/ads/PlacementSlot";
import { useSiteRuntime } from "@/components/ads/SiteRuntimeProvider";
import { SaveButton } from "@/components/library/SaveButton";
import { Thumb } from "@/components/movie/Thumb";
import { TrailerModal } from "@/components/movie/TrailerModal";
import { CreateRoomModal } from "@/components/room/CreateRoomModal";
import { CheckIcon, ChevronLeftIcon, DatabaseIcon, PlayIcon, ThinWatchTogetherIcon } from "@/components/ui/icons";
import { nfoUrl, subtitleUrl } from "@/lib/api";
import {
  EMBED_IFRAME_CONFIG,
  pickPreferredServerIndex,
  resolvePlayableStream,
} from "@/lib/stream";
import { useHydrated } from "@/lib/browser-store";
import {
  getBestMovieImage,
  getFallbackMovieImage,
  ratingLabel,
  statusLabel,
  typeLabel,
} from "@/lib/format";
import { PROVIDERS } from "@/lib/nav";
import {
  useChapters,
  useIntroSkips,
  usePlaybackPositions,
  useWatchHistory,
} from "@/lib/library";
import type { Chapter } from "@/lib/library";
import { ChapterList } from "@/components/watch/ChapterList";
import { DetailTabs, type DetailTabId, type DetailTabItem } from "@/components/watch/DetailTabs";
import { MovieComments } from "@/components/watch/MovieComments";
import { MovieGallery, type GalleryImage } from "@/components/watch/MovieGallery";
import { useChapterThumbs } from "@/components/watch/useChapterThumbs";
import { useSceneSplit } from "@/components/watch/useSceneSplit";
import { VideoPlayer } from "@/components/watch/VideoPlayer";
import type { MovieDetail, Subtitle } from "@/lib/types";

export interface WatchRoomBridge {
  roomId: string;
  serverIndex: number;
  episodeIndex: number;
  canControl: boolean;
  initialStartAt: number;
  syncCommand: { id: number; action: "play" | "pause" | "seek"; time: number } | null;
  onSyncAction: (action: "play" | "pause" | "seek", time: number) => void;
  onSelectEpisode: (serverIndex: number, episodeIndex: number, episodeName: string | null) => void;
  roomBanner?: ReactNode;
  roomPanel?: ReactNode;
  roomRecommended?: ReactNode;
  onPlaybackModeChange?: (isEmbedOnly: boolean) => void;
}

interface WatchClientProps {
  movie: MovieDetail;
  /** Khoi mo ta duoc render san o phia server. */
  children: ReactNode;
  /** Danh sach dien vien, render san o phia server, dat ngay duoi thong tin phim. */
  cast?: ReactNode;
  /** Danh sach phim lien quan, render san o phia server, dat o cot phai. */
  related?: ReactNode;
  /** Che do xem chung: dong bo tap phim va dieu khien phat theo phong. */
  roomMode?: WatchRoomBridge;
  /** Anh nen do phan giai cao tu TMDB cho phan header. */
  backdropUrl?: string | null;
  /** Bo anh tong hop cho tab Gallery. */
  tmdbImages?: GalleryImage[];
  /** Tu dong mo khung phat khi truy cap kem ?play=1. */
  initialShowPlayer?: boolean;
  /** Server duoc chon san tu URL khi chuyen tu trang Thong tin sang Xem phim. */
  initialServerIndex?: number | null;
  /** Tap phim duoc chon san tu URL khi chuyen tu trang Thong tin sang Xem phim. */
  initialEpisodeIndex?: number | null;
}

interface Position {
  server: number;
  episode: number;
}

const START: Position = { server: 0, episode: 0 };

/**
 * Loai bo ten nguon ben thu ba khoi nhan hien thi Server am thanh,
 * giu giao dien trung tinh ("Vietsub #1", "Thuyet minh #1", "Ban phat #1").
 */
function neutralServerLabel(rawName: string, index: number): string {
  const cleaned = rawName
    .replace(/\b(kkphim|nguonc|vsmov|ophim|homelab|kho\s*ri[eê]ng)\b/gi, "")
    .replace(/\[\s*\]|\(\s*\)/g, "")
    .replace(/^[\s\-–:|]+|[\s\-–:|]+$/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  return cleaned || `Bản phát #${index + 1}`;
}

function ShareIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      width={17}
      height={17}
    >
      <circle cx="18" cy="5" r="3" />
      <circle cx="6" cy="12" r="3" />
      <circle cx="18" cy="19" r="3" />
      <path d="m8.59 13.51 6.83 3.98M15.41 6.51l-6.82 3.98" />
    </svg>
  );
}

/**
 * Man hinh chi tiet & xem phim hop nhat 3 cot:
 * - Header Backdrop toan chieu ngang kem nut Xem Ngay, Chia se, Xem chung va DetailTabs.
 * - Cot trai (25%): Poster doc 2:3, tom tat day du va bang thong tin chi tiet.
 * - Cot giua (50%): Khung phat 16:9 (#watch-player-stage), chon Server, luoi tap va noi dung tab.
 * - Cot phai (25%): Banner va danh sach Phim de xuat danh so 1, 2, 3...
 *
 * Khi `roomMode` duoc truyen vao (trang Xem chung), giu nguyen bo cuc phong xem chung
 * voi trinh phat hien san va khung chat dong bo.
 */
export function WatchClient({
  movie,
  children,
  cast,
  related,
  roomMode,
  backdropUrl = null,
  tmdbImages,
  initialShowPlayer = false,
  initialServerIndex = null,
  initialEpisodeIndex = null,
}: WatchClientProps) {
  const router = useRouter();
  const { site, movieOverrides } = useSiteRuntime();
  const movieOverride = movieOverrides[`${movie.provider}:${movie.slug}`];
  // Memo hoa de tham chieu on dinh, neu khong mang phu thuoc cua useEffect ben duoi
  // se doi moi lan render va ghi lich su lien tuc.
  const servers = useMemo(
    () => movie.servers.filter((server) => server.episodes.length > 0),
    [movie.servers],
  );

  const { entryFor, record } = useWatchHistory();
  const saved = entryFor(movie.slug, movie.provider);

  const defaultServerIndex = useMemo(() => pickPreferredServerIndex(servers), [servers]);
  const explicitStart = useMemo<Position | null>(() => {
    if (initialServerIndex === null && initialEpisodeIndex === null) return null;
    return {
      server: initialServerIndex ?? defaultServerIndex,
      episode: initialEpisodeIndex ?? 0,
    };
  }, [initialServerIndex, initialEpisodeIndex, defaultServerIndex]);

  // Lua chon trong phien nay duoc uu tien hon URL va vi tri da luu; trong phong xem chung
  // thi server/tap do trang thai phong quyet dinh.
  const [picked, setPicked] = useState<Position | null>(null);
  const wanted = roomMode
    ? { server: roomMode.serverIndex, episode: roomMode.episodeIndex }
    : (picked ??
      explicitStart ??
      (saved
        ? { server: saved.serverIndex, episode: saved.episodeIndex }
        : { server: defaultServerIndex, episode: START.episode }));

  // Nguon co the da doi so tap ke tu lan xem truoc nen phai kep lai cho hop le.
  const serverIndex = servers[wanted.server] ? wanted.server : defaultServerIndex;
  const episodeIndex = servers[serverIndex]?.episodes[wanted.episode] ? wanted.episode : 0;

  const currentServer = servers[serverIndex];
  const currentEpisode = currentServer?.episodes[episodeIndex];

  // Moi nguon deu qua resolver chung de loc QC.
  const playable = useMemo(
    () => resolvePlayableStream(currentEpisode, movie.provider),
    [currentEpisode, movie.provider],
  );
  const activeM3u8 = playable.sourceKind === "hls" ? playable.streamUrl : null;
  const activeDirect = playable.sourceKind === "file" ? playable.streamUrl : null;

  // Doi sang duong cung goc mot lan o day, de VideoPlayer khong phai biet gi ve
  // cach backend dat duong dan.
  const episodeSubtitles = useMemo(
    () =>
      (currentEpisode?.subtitles ?? []).map((track) => ({
        ...track,
        url: subtitleUrl(track.url),
      })),
    [currentEpisode],
  );

  const [theater, setTheater] = useState(false);
  const [trailerOpen, setTrailerOpen] = useState(false);
  const [createRoomOpen, setCreateRoomOpen] = useState(false);
  const playerOpen = Boolean(roomMode || initialShowPlayer);
  const [activeTab, setActiveTab] = useState<DetailTabId>("info");
  const [copiedShare, setCopiedShare] = useState(false);

  const playerStageRef = useRef<HTMLDivElement>(null);
  const tabPanelRef = useRef<HTMLDivElement>(null);
  const shareTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (shareTimerRef.current) window.clearTimeout(shareTimerRef.current);
    };
  }, []);

  const toggleTheater = useCallback(() => setTheater((current) => !current), []);
  const closeTrailer = useCallback(() => setTrailerOpen(false), []);
  const closeCreateRoom = useCallback(() => setCreateRoomOpen(false), []);
  const handleRoomCreated = useCallback(
    (roomId: string) => {
      setCreateRoomOpen(false);
      router.push(`/xem-chung/${roomId}`);
    },
    [router],
  );

  const infoPageHref = useMemo(
    () =>
      movie.provider && movie.provider !== "kkphim"
        ? `/phim/${movie.slug}?provider=${movie.provider}`
        : `/phim/${movie.slug}`,
    [movie.slug, movie.provider],
  );

  const buildWatchHref = useCallback(
    (targetServer?: number, targetEpisode?: number) => {
      const search = new URLSearchParams();
      if (movie.provider && movie.provider !== "kkphim") {
        search.set("provider", movie.provider);
      }
      search.set("play", "1");
      if (typeof targetServer === "number") search.set("server", String(targetServer));
      if (typeof targetEpisode === "number") search.set("ep", String(targetEpisode));
      return `/phim/${movie.slug}?${search.toString()}`;
    },
    [movie.slug, movie.provider],
  );

  const scrollToStage = useCallback(() => {
    requestAnimationFrame(() => {
      playerStageRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }, []);

  const handleWatchNow = useCallback(() => {
    if (!playerOpen) {
      router.push(buildWatchHref(serverIndex, episodeIndex));
      return;
    }
    scrollToStage();
  }, [playerOpen, router, buildWatchHref, serverIndex, episodeIndex, scrollToStage]);

  const handleTabChange = useCallback((nextTab: DetailTabId) => {
    setActiveTab(nextTab);
    requestAnimationFrame(() => {
      tabPanelRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
  }, []);

  const handleShare = useCallback(() => {
    if (typeof window === "undefined" || !navigator.clipboard) return;
    void navigator.clipboard.writeText(window.location.href).then(() => {
      setCopiedShare(true);
      if (shareTimerRef.current) window.clearTimeout(shareTimerRef.current);
      shareTimerRef.current = window.setTimeout(() => setCopiedShare(false), 2000);
    });
  }, []);

  const hydrated = useHydrated();
  const { positionOf, remember } = usePlaybackPositions();
  const { introOf, rememberIntro, forgetIntro } = useIntroSkips();

  const movieKey = `${movie.provider}:${movie.slug}`;
  const onSetIntro = useCallback(
    (seconds: number | null) => {
      if (seconds === null) {
        forgetIntro(movieKey);
      } else {
        rememberIntro(movieKey, seconds);
      }
    },
    [movieKey, rememberIntro, forgetIntro],
  );

  const positionKey = `${movie.provider}:${movie.slug}:${serverIndex}:${episodeIndex}`;

  // Chuong gan voi noi dung tung tap nen dung chung khoa voi vi tri xem, khong
  // dung khoa cua ca bo phim nhu moc gioi thieu.
  const { chaptersOf, addChapter, setChapters, renameChapter, removeChapter, clearChapters } =
    useChapters();
  const chapters = chaptersOf(positionKey);

  // Vi tri hien tai giu trong ref chu khong phai state: no doi vai lan moi giay,
  // dua vao state se lam ca trang render lai lien tuc.
  const position = useRef(0);
  const getCurrentTime = useCallback(() => position.current, []);

  // Thoi luong thi nguoc lai - chi doi mot lan moi tap nen giu trong state duoc.
  const [duration, setDuration] = useState(0);

  // Ghi vi tri toi da 5 giay mot lan, tranh ghi localStorage lien tuc theo timeupdate.
  const lastSaved = useRef(0);
  const onProgress = useCallback(
    (seconds: number, total: number) => {
      position.current = seconds;
      setDuration(total);

      if (Math.abs(seconds - lastSaved.current) < 5) return;
      lastSaved.current = seconds;
      remember(positionKey, seconds, total);
    },
    [positionKey, remember],
  );

  // Bam mot chuong o danh sach thi gui yeu cau nhay xuong khung phat. Dung kem `id`
  // de bam lai dung chuong do van tinh la mot yeu cau moi.
  const [seekRequest, setSeekRequest] = useState<{ at: number; id: number } | null>(null);
  const onSeekChapter = useCallback((at: number) => {
    setSeekRequest({ at, id: Date.now() });
  }, []);

  const onAddChapter = useCallback(
    (at: number, title: string) => addChapter(positionKey, at, title),
    [addChapter, positionKey],
  );
  const onRenameChapter = useCallback(
    (at: number, title: string) => renameChapter(positionKey, at, title),
    [renameChapter, positionKey],
  );
  const onRemoveChapter = useCallback(
    (at: number) => removeChapter(positionKey, at),
    [removeChapter, positionKey],
  );
  const onClearChapters = useCallback(
    () => clearChapters(positionKey),
    [clearChapters, positionKey],
  );

  // Ket qua quet canh do vao cung cho voi chuong tu dat, chi khac cai ten mac dinh.
  const onDetected = useCallback(
    (cuts: number[]) => {
      setChapters(
        positionKey,
        cuts.map((at, index) => ({ at, title: `Cảnh ${index + 1}` })),
      );
    },
    [setChapters, positionKey],
  );

  const split = useSceneSplit(activeM3u8, onDetected);

  // Anh khung hinh cho tung moc, de nhin ma dat ten. Danh sach giay duoc memo hoa
  // vi hook ben trong dua vao no de biet con thieu anh nao.
  const chapterTimes = useMemo(() => chapters.map((chapter) => chapter.at), [chapters]);
  const thumbs = useChapterThumbs(activeM3u8, chapterTimes);

  // "Tap 5/24" - dat ca trong khung phat lan canh tieu de, de khong phai keo xuong
  // danh sach tap moi biet dang xem toi dau.
  const episodeCount = currentServer?.episodes.length ?? 0;
  const episodeLabel = episodeCount > 1 ? `Tập ${episodeIndex + 1}/${episodeCount}` : null;

  const selectPosition = useCallback(
    (nextServer: number, nextEpisode: number, shouldScroll = false) => {
      if (roomMode) {
        if (!roomMode.canControl) return;
        const epName = servers[nextServer]?.episodes[nextEpisode]?.name ?? null;
        roomMode.onSelectEpisode(nextServer, nextEpisode, epName);
        return;
      }
      if (!playerOpen) {
        router.push(buildWatchHref(nextServer, nextEpisode));
        return;
      }
      setPicked({ server: nextServer, episode: nextEpisode });
      if (shouldScroll) {
        scrollToStage();
      }
    },
    [roomMode, servers, playerOpen, router, buildWatchHref, scrollToStage],
  );

  const hasNext = currentServer ? episodeIndex < currentServer.episodes.length - 1 : false;
  const goNext = useCallback(() => {
    if (!hasNext) return;
    selectPosition(serverIndex, episodeIndex + 1);
  }, [hasNext, selectPosition, serverIndex, episodeIndex]);

  // Ten tap ke, hien tren man hinh het tap. Uu tien ten that, khong co thi danh so.
  const nextEpisodeName = hasNext
    ? (currentServer?.episodes[episodeIndex + 1]?.name ?? `Tập ${episodeIndex + 2}`)
    : null;

  const hasPrevious = episodeCount > 1 && episodeIndex > 0;
  const goPrevious = useCallback(() => {
    if (episodeIndex <= 0) return;
    selectPosition(serverIndex, episodeIndex - 1);
  }, [selectPosition, serverIndex, episodeIndex]);

  // Chi ghi lich su xem khi dang o trang phat video (playerOpen = true),
  // khong tu ghi vao Dang xem khi nguoi dung moi mo trang Thong tin phim.
  useEffect(() => {
    if (!hydrated || !currentEpisode || !playerOpen) return;
    record(movie, {
      serverIndex,
      episodeIndex,
      serverName: currentServer?.serverName ?? null,
      episodeName: currentEpisode.name,
    });
  }, [hydrated, playerOpen, movie, record, serverIndex, episodeIndex, currentServer, currentEpisode]);

  const recordedViewKeyRef = useRef<string | null>(null);

  // Ghi nhan 1 luot xem cho moi (provider, slug) chi khi trinh phat dang mo (playerOpen = true).
  useEffect(() => {
    if (!playerOpen) return;
    const viewKey = `${movie.provider}:${movie.slug}`;
    if (recordedViewKeyRef.current === viewKey) return;
    recordedViewKeyRef.current = viewKey;

    fetch(`/api/movies/${encodeURIComponent(movie.slug)}/view`, {
      method: "POST",
      keepalive: true,
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        provider: movie.provider,
        movie: {
          id: movie.id,
          slug: movie.slug,
          name: movie.name,
          originName: movie.originName,
          posterUrl: movie.posterUrl,
          thumbUrl: movie.thumbUrl,
          year: movie.year,
          type: movie.type,
          quality: movie.quality,
          lang: movie.lang,
          time: movie.time,
          episodeCurrent: movie.episodeCurrent,
          categories: movie.categories,
          countries: movie.countries,
          tmdb: movie.tmdb,
          imdb: movie.imdb,
          provider: movie.provider,
          modifiedAt: movie.modifiedAt,
        },
      }),
    }).catch(() => undefined);
  }, [playerOpen, movie]);

  const chips = useMemo(
    () =>
      [
        ratingLabel("TMDB", movie.tmdb),
        ratingLabel("IMDb", movie.imdb),
        typeLabel(movie.type),
        statusLabel(movie.status),
        movie.quality,
        movie.lang,
        movie.time,
        movie.year ? `Năm ${movie.year}` : null,
        movie.episodeCurrent || (movie.episodeTotal ? `${movie.episodeTotal} tập` : null),
      ].filter((value): value is string => Boolean(value)),
    [movie],
  );

  const headerChips = useMemo(
    () =>
      [
        movie.year ? String(movie.year) : null,
        movie.countries.map((c) => c.name).join(", ") || null,
        ratingLabel("TMDB", movie.tmdb),
        ratingLabel("IMDb", movie.imdb),
        movie.quality,
        movie.episodeCurrent,
      ].filter((value): value is string => Boolean(value)),
    [movie],
  );

  const galleryImages = useMemo<GalleryImage[]>(() => {
    if (tmdbImages && tmdbImages.length > 0) {
      return tmdbImages;
    }
    const candidates: Array<{ url: string | null | undefined; label: string }> = [
      { url: backdropUrl, label: `${movie.name} — Ảnh nền` },
      { url: movie.thumbUrl, label: `${movie.name} — Ảnh ngang` },
      { url: movie.posterUrl, label: `${movie.name} — Poster` },
    ];
    const seen = new Set<string>();
    const list: GalleryImage[] = [];
    for (const item of candidates) {
      const clean = item.url?.trim();
      if (!clean || seen.has(clean)) continue;
      seen.add(clean);
      list.push({ url: clean, label: item.label });
    }
    return list;
  }, [tmdbImages, backdropUrl, movie.name, movie.thumbUrl, movie.posterUrl]);

  const detailTabs = useMemo<readonly DetailTabItem[]>(
    () => [
      { id: "info", label: "Thông tin" },
      { id: "gallery", label: "Gallery", count: galleryImages.length },
      { id: "cast", label: "Diễn viên" },
      { id: "related", label: "Đề xuất" },
    ],
    [galleryImages.length],
  );

  const heroBackdrop = useMemo(
    () => backdropUrl || getBestMovieImage(movie, "landscape"),
    [backdropUrl, movie],
  );
  const portraitSrc = useMemo(() => getBestMovieImage(movie, "portrait"), [movie]);
  const portraitFallback = useMemo(() => getFallbackMovieImage(movie, "portrait"), [movie]);
  const tmdbScore = useMemo(() => ratingLabel("TMDB", movie.tmdb), [movie.tmdb]);
  const imdbScore = useMemo(() => ratingLabel("IMDb", movie.imdb), [movie.imdb]);

  const player = (
    <Stage
      movie={movie}
      episodeName={currentEpisode?.name ?? null}
      m3u8={activeM3u8}
      rawM3u8={playable.sourceKind === "hls" ? playable.rawStreamUrl : null}
      direct={activeDirect}
      subtitles={episodeSubtitles}
      embed={playable.embedUrl}
      startAt={roomMode ? roomMode.initialStartAt : positionOf(positionKey)}
      poster={movie.thumbUrl ?? movie.posterUrl}
      introEnd={introOf(movieKey)}
      onSetIntro={onSetIntro}
      onProgress={onProgress}
      theater={theater}
      onToggleTheater={toggleTheater}
      onNext={hasNext ? goNext : undefined}
      onPrevious={hasPrevious ? goPrevious : undefined}
      episodeLabel={episodeLabel}
      nextEpisodeName={nextEpisodeName}
      chapters={chapters}
      seekRequest={seekRequest}
      syncCommand={roomMode?.syncCommand}
      onSyncAction={roomMode?.onSyncAction}
      canControlPlayback={roomMode ? roomMode.canControl : true}
      disablePreroll={Boolean(roomMode)}
      onPlaybackModeChange={roomMode?.onPlaybackModeChange}
    />
  );

  const chapterList = (
    <ChapterList
      chapters={chapters}
      thumbs={thumbs}
      getCurrentTime={getCurrentTime}
      duration={duration}
      onAdd={onAddChapter}
      onRename={onRenameChapter}
      onRemove={onRemoveChapter}
      onSeek={onSeekChapter}
      onClearAll={onClearChapters}
      split={split}
    />
  );

  // Che do phong xem chung: giu nguyen bo cuc trinh phat hien san + khung chat dong bo.
  if (roomMode) {
    return (
      <div>
        {theater && <div className="bg-black pt-16 md:pt-0">{player}</div>}

        <div className="px-5 pb-14 pt-6 sm:px-8 md:pt-6 lg:px-12">
          <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_402px]">
            <div className="min-w-0">
              {roomMode.roomBanner}
              {!theater && player}
              {(movieOverride?.notice || site.playerNoticeText) && (
                <p className="mt-3 rounded-xl border border-brand/30 bg-brand/10 px-4 py-2 text-xs text-fg">
                  {movieOverride?.notice || site.playerNoticeText}
                </p>
              )}
              <PlacementSlot placement="watch_below_player" className="mt-4" />
              <div className="mt-5 flex flex-wrap items-baseline gap-x-3 gap-y-1.5">
                <h1 className="text-xl font-bold leading-7 text-fg sm:text-2xl">
                  {movie.name}
                  {currentEpisode?.name ? ` - ${currentEpisode.name}` : ""}
                </h1>

                {episodeLabel && (
                  <span className="rounded-full border border-brand/40 bg-brand/15 px-3 py-0.5 text-xs font-semibold text-brand">
                    {episodeLabel}
                  </span>
                )}
              </div>

              {movie.originName && (
                <p className="mt-1 text-sm font-medium text-muted">{movie.originName}</p>
              )}

              <div className="mt-4 flex flex-wrap items-center gap-2.5">
                <SaveButton movie={movie} variant="pill" />
                {movie.trailerUrl && (
                  <button
                    type="button"
                    onClick={() => setTrailerOpen(true)}
                    className="flex h-9 items-center gap-2 rounded-full border border-border bg-chip px-4 text-sm font-medium text-fg transition hover:border-brand/40 hover:bg-chip-hover"
                  >
                    <PlayIcon width={17} height={17} className="text-brand" />
                    Trailer
                  </button>
                )}

                <a
                  href={nfoUrl(movie.slug, movie.provider)}
                  title="Tải file NFO cho Kodi / Jellyfin / Emby"
                  className="flex h-9 items-center gap-2 rounded-full border border-border bg-chip px-4 text-sm font-medium text-fg transition hover:border-brand/40 hover:bg-chip-hover"
                >
                  <DatabaseIcon width={17} height={17} />
                  Tải NFO
                </a>
              </div>

              <ul className="mt-4 flex flex-wrap gap-2">
                {chips.map((chip) => (
                  <li
                    key={chip}
                    className="rounded-lg border border-border bg-surface/70 px-3 py-1.5 text-xs font-medium text-fg"
                  >
                    {chip}
                  </li>
                ))}
              </ul>

              {(movie.categories.length > 0 || movie.countries.length > 0) && (
                <ul className="mt-3 flex flex-wrap gap-2">
                  {movie.categories.map((category) => (
                    <li key={`c-${category.slug}`}>
                      <Link
                        href={`/the-loai/${category.slug}`}
                        className="inline-block rounded-full border border-border bg-chip px-3 py-1 text-xs text-fg transition hover:border-brand/40 hover:bg-chip-hover"
                      >
                        {category.name}
                      </Link>
                    </li>
                  ))}
                  {movie.countries.map((country) => (
                    <li key={`n-${country.slug}`}>
                      <Link
                        href={`/quoc-gia/${country.slug}`}
                        className="inline-block rounded-full border border-border bg-chip px-3 py-1 text-xs text-fg transition hover:border-brand/40 hover:bg-chip-hover"
                      >
                        {country.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}

              {roomMode.roomRecommended}

              {cast}

              {chapterList}

              {children}
            </div>

            <aside className="min-w-0 space-y-5">
              {roomMode.roomPanel}

              {servers.length === 0 ? (
                <div className="rounded-2xl border border-border bg-surface/70 px-4 py-6 text-sm text-muted">
                  Máy chủ hiện chưa có tập phim nào.
                </div>
              ) : (
                <div className="rounded-2xl border border-border bg-surface/70 backdrop-blur-md">
                  <div className="flex items-center justify-between border-b border-border px-4 py-3.5">
                    <h2 className="text-sm font-semibold text-fg">
                      Danh sách tập
                      <span className="ml-2 font-normal text-muted">
                        {currentServer?.episodes.length ?? 0} tập
                      </span>
                    </h2>
                    {!roomMode.canControl && (
                      <span className="text-[11px] text-muted">Chỉ chủ phòng đổi tập</span>
                    )}
                  </div>

                  {servers.length > 1 && (
                    <div className="no-scrollbar flex gap-2 overflow-x-auto border-b border-border px-4 py-3">
                      {servers.map((server, index) => (
                        <button
                          key={`${server.serverName}-${index}`}
                          type="button"
                          disabled={!roomMode.canControl}
                          onClick={() => selectPosition(index, 0)}
                          className={`shrink-0 whitespace-nowrap rounded-full border px-3 py-1 text-xs transition disabled:cursor-not-allowed disabled:opacity-60 ${
                            index === serverIndex
                              ? "border-brand bg-brand font-bold text-brand-fg"
                              : "border-border bg-chip text-fg hover:bg-chip-hover"
                          }`}
                        >
                          {neutralServerLabel(server.serverName, index)}
                        </button>
                      ))}
                    </div>
                  )}

                  <ul className="grid max-h-[520px] grid-cols-3 gap-2 overflow-y-auto p-4 sm:grid-cols-4 xl:grid-cols-3">
                    {currentServer?.episodes.map((episode, index) => {
                      const active = index === episodeIndex;
                      return (
                        <li key={`${episode.slug}-${index}`}>
                          <button
                            type="button"
                            disabled={!roomMode.canControl}
                            onClick={() => selectPosition(serverIndex, index)}
                            aria-current={active ? "true" : undefined}
                            className={`flex h-9 w-full items-center justify-center gap-1 rounded-xl border px-2 text-xs transition disabled:cursor-not-allowed disabled:opacity-60 ${
                              active
                                ? "border-brand bg-brand font-bold text-brand-fg shadow"
                                : "border-border bg-chip text-fg hover:border-brand/40 hover:bg-chip-hover"
                            }`}
                          >
                            {active && <PlayIcon width={13} height={13} />}
                            <span className="truncate">{episode.name ?? index + 1}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}

              {related}
            </aside>
          </div>
        </div>

        <TrailerModal
          open={trailerOpen}
          title={movie.name}
          trailerUrl={movie.trailerUrl}
          onClose={closeTrailer}
        />
      </div>
    );
  }

  return (
    <div className="min-w-0 overflow-x-clip pb-14">
      {/* Che do rap: khung phat rong het chieu ngang phia tren. */}
      {theater && playerOpen && <div className="bg-black pt-16 md:pt-0">{player}</div>}

      {/* Header Backdrop toan chieu ngang */}
      <header className="relative overflow-hidden border-b border-border bg-canvas">
        {heroBackdrop && (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={heroBackdrop}
              alt=""
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 size-full object-cover object-center opacity-50"
            />
          </>
        )}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-canvas via-canvas/75 to-canvas/30"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-canvas via-canvas/70 to-transparent"
        />

        <div className="relative mx-auto max-w-[1600px] px-4 pb-5 pt-6 sm:px-6 md:pt-8 lg:px-10">
          <div className="max-w-3xl">
            <div className="flex flex-wrap items-center gap-2">
              {typeLabel(movie.type) && (
                <span className="rounded-full border border-brand/40 bg-brand/15 px-3 py-0.5 text-xs font-semibold text-brand">
                  {typeLabel(movie.type)}
                </span>
              )}
              {statusLabel(movie.status) && (
                <span className="rounded-full border border-border bg-surface/80 px-3 py-0.5 text-xs font-medium text-fg backdrop-blur-sm">
                  {statusLabel(movie.status)}
                </span>
              )}
              {playerOpen && episodeLabel && (
                <span className="rounded-full border border-brand/40 bg-brand/15 px-3 py-0.5 text-xs font-semibold text-brand">
                  {episodeLabel}
                </span>
              )}
            </div>

            <h1 className="mt-3 text-2xl font-bold tracking-tight text-fg sm:text-3xl lg:text-4xl">
              {movie.name}
              {playerOpen && currentEpisode?.name ? ` — ${currentEpisode.name}` : ""}
            </h1>

            {movie.originName && (
              <p className="mt-1.5 text-sm font-medium text-muted sm:text-base">
                {movie.originName}
              </p>
            )}

            {headerChips.length > 0 && (
              <ul className="mt-3.5 flex flex-wrap gap-2">
                {headerChips.map((chip) => (
                  <li
                    key={chip}
                    className="rounded-lg border border-border bg-surface/75 px-2.5 py-1 text-xs font-medium text-fg backdrop-blur-sm"
                  >
                    {chip}
                  </li>
                ))}
              </ul>
            )}

            <div className="mt-5 flex flex-wrap items-center gap-2.5">
              {playerOpen ? (
                <Link
                  href={infoPageHref}
                  className="inline-flex h-10 items-center gap-1.5 rounded-full border border-border bg-chip px-4 text-sm font-semibold text-fg transition hover:border-brand/45 hover:bg-chip-hover"
                >
                  <ChevronLeftIcon width={16} height={16} />
                  Thông tin phim
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={handleWatchNow}
                  className="inline-flex h-10 items-center gap-2 rounded-full bg-white px-6 text-sm font-bold text-neutral-950 shadow-lg transition hover:bg-neutral-200 active:scale-[0.98]"
                >
                  <PlayIcon width={18} height={18} />
                  Xem Ngay
                </button>
              )}

              <SaveButton movie={movie} variant="pill" />

              <button
                type="button"
                onClick={handleShare}
                className="flex h-9 items-center gap-2 rounded-full border border-border bg-chip px-4 text-sm font-medium text-fg transition hover:border-brand/40 hover:bg-chip-hover"
              >
                {copiedShare ? (
                  <CheckIcon width={16} height={16} className="text-brand" />
                ) : (
                  <ShareIcon />
                )}
                <span>{copiedShare ? "Đã chép link" : "Chia sẻ"}</span>
              </button>

              <button
                type="button"
                onClick={() => setCreateRoomOpen(true)}
                className="flex h-9 items-center gap-2 rounded-full border border-brand/40 bg-brand/15 px-4 text-sm font-semibold text-brand transition hover:bg-brand/25"
              >
                <ThinWatchTogetherIcon width={17} height={17} />
                Xem chung
              </button>

              {movie.trailerUrl && (
                <button
                  type="button"
                  onClick={() => setTrailerOpen(true)}
                  className="flex h-9 items-center gap-2 rounded-full border border-border bg-chip px-4 text-sm font-medium text-fg transition hover:border-brand/40 hover:bg-chip-hover"
                >
                  <PlayIcon width={17} height={17} className="text-brand" />
                  Trailer
                </button>
              )}

              <a
                href={nfoUrl(movie.slug, movie.provider)}
                title="Tải file NFO cho Kodi / Jellyfin / Emby"
                className="flex h-9 items-center gap-2 rounded-full border border-border bg-chip px-4 text-sm font-medium text-fg transition hover:border-brand/40 hover:bg-chip-hover"
              >
                <DatabaseIcon width={17} height={17} />
                Tải NFO
              </a>
            </div>
          </div>

          <div className="mt-6">
            <DetailTabs activeTab={activeTab} onChange={handleTabChange} tabs={detailTabs} />
          </div>
        </div>
      </header>

      {/* Bo cuc 3 cot: Trai 25% (Poster + Mo ta + Bang chi tiet), Giua 50% (Player + Server + Tap + Tab), Phai 25% (De xuat) */}
      <div className="mx-auto max-w-[1600px] px-4 py-6 sm:px-6 lg:px-10">
        <div className="grid grid-cols-1 items-start gap-6 md:grid-cols-2 lg:grid-cols-12">
          {/* Cot trai (~25%) */}
          <aside className="min-w-0 space-y-5 md:col-span-1 lg:col-span-3">
            <div className="rounded-2xl border border-border bg-surface/80 p-4 backdrop-blur-md">
              <div className="relative mx-auto aspect-[2/3] w-full max-w-[260px] overflow-hidden rounded-xl bg-surface-hover shadow-lg lg:max-w-none">
                <Thumb
                  src={portraitSrc}
                  fallbackSrc={portraitFallback}
                  alt={movie.name}
                  sizes="(max-width: 1024px) 260px, 24vw"
                  objectPosition="top"
                  expectedAspect="portrait"
                  priority
                />
                {movie.quality && (
                  <span className="pointer-events-none absolute left-2.5 top-2.5 rounded-md bg-black/80 px-2 py-0.5 text-[11px] font-bold tracking-wide text-white backdrop-blur-sm">
                    {movie.quality}
                  </span>
                )}
                {movie.lang && (
                  <span className="pointer-events-none absolute bottom-2.5 left-2.5 rounded-md bg-black/75 px-2 py-0.5 text-[11px] font-medium text-white/95 backdrop-blur-sm">
                    {movie.lang}
                  </span>
                )}
              </div>

              <div className="mt-4">
                <h2 className="text-base font-bold text-fg">{movie.name}</h2>
                {movie.originName && (
                  <p className="mt-0.5 text-xs font-medium text-muted">{movie.originName}</p>
                )}
              </div>

              <div className="mt-3 border-t border-border pt-3">
                <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-muted">
                  Giới thiệu phim
                </p>
                {movie.content ? (
                  <div
                    className="movie-content text-xs leading-relaxed text-fg/90 sm:text-sm"
                    // Mo ta tu nguon co san the HTML don gian (p, br, i...).
                    dangerouslySetInnerHTML={{ __html: movie.content }}
                  />
                ) : (
                  <p className="text-xs leading-relaxed text-muted">
                    Hiện chưa có mô tả nội dung cho phim này.
                  </p>
                )}
              </div>

              <dl className="mt-4 space-y-2.5 border-t border-border pt-3 text-xs">
                {movie.countries.length > 0 && (
                  <div className="flex items-start justify-between gap-3">
                    <dt className="shrink-0 text-muted">Quốc gia</dt>
                    <dd className="flex flex-wrap justify-end gap-1 text-right text-fg">
                      {movie.countries.map((country, idx) => (
                        <span key={country.slug}>
                          <Link
                            href={`/quoc-gia/${country.slug}`}
                            className="font-medium hover:text-brand hover:underline"
                          >
                            {country.name}
                          </Link>
                          {idx < movie.countries.length - 1 ? "," : ""}
                        </span>
                      ))}
                    </dd>
                  </div>
                )}

                {movie.categories.length > 0 && (
                  <div className="flex items-start justify-between gap-3">
                    <dt className="shrink-0 text-muted">Thể loại</dt>
                    <dd className="flex flex-wrap justify-end gap-1.5 text-right">
                      {movie.categories.map((category) => (
                        <Link
                          key={category.slug}
                          href={`/the-loai/${category.slug}`}
                          className="rounded-full border border-border bg-chip px-2 py-0.5 text-[11px] font-medium text-fg transition hover:border-brand/40 hover:bg-chip-hover"
                        >
                          {category.name}
                        </Link>
                      ))}
                    </dd>
                  </div>
                )}

                {movie.directors.length > 0 && (
                  <MetaRow label="Đạo diễn" value={movie.directors.join(", ")} />
                )}
                <MetaRow label="Trạng thái" value={statusLabel(movie.status)} />
                <MetaRow
                  label="Số tập"
                  value={
                    movie.episodeCurrent && movie.episodeTotal
                      ? `${movie.episodeCurrent} / ${movie.episodeTotal}`
                      : (movie.episodeCurrent ?? movie.episodeTotal)
                  }
                />
                <MetaRow label="Thời lượng" value={movie.time} />
                {(tmdbScore || imdbScore) && (
                  <MetaRow
                    label="Đánh giá"
                    value={[tmdbScore, imdbScore].filter(Boolean).join(" · ")}
                  />
                )}
              </dl>
            </div>
          </aside>

          {/* Cot giua (~50%): Khi o che do xem (?play=1) hien trinh phat video; khi o trang thong tin chi hien Server + Tap + Tab */}
          <main className="min-w-0 space-y-5 md:order-first md:col-span-2 lg:order-none lg:col-span-6">
            {playerOpen && !theater && (
              <div
                id="watch-player-stage"
                ref={playerStageRef}
                className="scroll-mt-20 md:scroll-mt-6"
              >
                {player}
              </div>
            )}

            {(movieOverride?.notice || site.playerNoticeText) && (
              <p className="rounded-xl border border-brand/30 bg-brand/10 px-4 py-2 text-xs text-fg">
                {movieOverride?.notice || site.playerNoticeText}
              </p>
            )}

            <PlacementSlot placement="watch_below_player" />

            {/* Khoi chon Server (nhan trung tinh Server #1..#4, khong lo ten nguon) */}
            <section className="rounded-2xl border border-border bg-surface/75 p-4 backdrop-blur-md">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xs font-bold uppercase tracking-wider text-muted">
                  Chọn Server
                </h2>
                {currentServer && (
                  <span className="text-xs font-medium text-fg">
                    {neutralServerLabel(currentServer.serverName, serverIndex)}
                  </span>
                )}
              </div>

              <div className="mt-3 flex flex-wrap gap-2">
                {PROVIDERS.map((item) => {
                  const active = item.code === movie.provider;
                  const target =
                    item.code === "kkphim"
                      ? `/tim-kiem?keyword=${encodeURIComponent(movie.name)}`
                      : `/tim-kiem?keyword=${encodeURIComponent(movie.name)}&provider=${item.code}`;
                  return active ? (
                    <span
                      key={item.code}
                      className="rounded-full border border-brand bg-brand px-3.5 py-1.5 text-xs font-bold text-brand-fg"
                    >
                      {item.shortLabel}
                    </span>
                  ) : (
                    <Link
                      key={item.code}
                      href={target}
                      title={`Tìm "${movie.name}" trên ${item.shortLabel}`}
                      className="rounded-full border border-border bg-chip px-3.5 py-1.5 text-xs font-medium text-fg/85 transition hover:border-brand/40 hover:bg-chip-hover"
                    >
                      {item.shortLabel}
                    </Link>
                  );
                })}
              </div>

              {servers.length > 1 && (
                <div className="mt-3 border-t border-border pt-3">
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted">
                    Bản phát / Ngôn ngữ
                  </p>
                  <div className="no-scrollbar flex gap-2 overflow-x-auto">
                    {servers.map((server, index) => (
                      <button
                        key={`${server.serverName}-${index}`}
                        type="button"
                        onClick={() => selectPosition(index, 0, true)}
                        className={`shrink-0 whitespace-nowrap rounded-full border px-3 py-1 text-xs transition ${
                          index === serverIndex
                            ? "border-brand bg-brand font-bold text-brand-fg"
                            : "border-border bg-chip text-fg hover:bg-chip-hover"
                        }`}
                      >
                        {neutralServerLabel(server.serverName, index)}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* Luoi danh sach tap phim */}
            {servers.length === 0 ? (
              <div className="rounded-2xl border border-border bg-surface/70 px-4 py-6 text-sm text-muted">
                Máy chủ hiện chưa có tập phim nào.
              </div>
            ) : (
              <section className="rounded-2xl border border-border bg-surface/75 backdrop-blur-md">
                <div className="flex items-center justify-between border-b border-border px-4 py-3.5">
                  <h2 className="text-sm font-semibold text-fg">
                    Danh sách tập
                    <span className="ml-2 font-normal text-muted">
                      {currentServer?.episodes.length ?? 0} tập
                    </span>
                  </h2>
                  {episodeLabel && (
                    <span className="text-xs font-medium text-brand">{episodeLabel}</span>
                  )}
                </div>

                <ul className="grid max-h-[360px] grid-cols-4 gap-2 overflow-y-auto p-4 sm:grid-cols-6 xl:grid-cols-6">
                  {currentServer?.episodes.map((episode, index) => {
                    const active = index === episodeIndex;
                    return (
                      <li key={`${episode.slug}-${index}`}>
                        <button
                          type="button"
                          onClick={() => selectPosition(serverIndex, index, true)}
                          aria-current={active ? "true" : undefined}
                          className={`flex h-9 w-full items-center justify-center gap-1 rounded-xl border px-2 text-xs transition ${
                            active
                              ? "border-brand bg-brand font-bold text-brand-fg shadow"
                              : "border-border bg-chip text-fg hover:border-brand/40 hover:bg-chip-hover"
                          }`}
                        >
                          {active && <PlayIcon width={12} height={12} />}
                          <span className="truncate">{episode.name ?? index + 1}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}

            {/* Noi dung theo Tab duoc chon tren DetailTabs */}
            <div
              id="watch-detail-tabs-panel"
              ref={tabPanelRef}
              role="tabpanel"
              aria-labelledby={`detail-tab-${activeTab}`}
              className="scroll-mt-20 md:scroll-mt-6"
            >
              {activeTab === "info" && (
                <div>
                  {playerOpen && chapterList}
                  <MovieComments movieProvider={movie.provider} movieSlug={movie.slug} />
                </div>
              )}

              {activeTab === "gallery" && <MovieGallery images={galleryImages} />}

              {activeTab === "cast" &&
                (cast ? (
                  cast
                ) : (
                  <p className="rounded-2xl border border-border bg-surface/70 px-5 py-8 text-center text-xs text-muted">
                    Chưa có thông tin diễn viên cho phim này.
                  </p>
                ))}

              {activeTab === "related" &&
                (related ? (
                  related
                ) : (
                  <p className="rounded-2xl border border-border bg-surface/70 px-5 py-8 text-center text-xs text-muted">
                    Chưa có phim đề xuất tương tự.
                  </p>
                ))}
            </div>
          </main>

          {/* Cot phai (~25%): Banner + Phim de xuat danh so */}
          <aside className="min-w-0 space-y-5 md:col-span-1 lg:col-span-3">
            <PlacementSlot placement="sidebar_banner" />
            {related}
          </aside>
        </div>
      </div>

      <TrailerModal
        open={trailerOpen}
        title={movie.name}
        trailerUrl={movie.trailerUrl}
        onClose={closeTrailer}
      />

      <CreateRoomModal
        open={createRoomOpen}
        movieSlug={movie.slug}
        provider={movie.provider}
        movieName={movie.name}
        posterUrl={movie.posterUrl ?? movie.thumbUrl}
        serverIndex={serverIndex}
        episodeIndex={episodeIndex}
        episodeName={currentEpisode?.name ?? null}
        onClose={closeCreateRoom}
        onCreated={handleRoomCreated}
      />
    </div>
  );
}

function MetaRow({ label, value }: { label: string; value: string | null | undefined }) {
  if (!value) return null;
  return (
    <div className="flex items-start justify-between gap-3">
      <dt className="shrink-0 text-muted">{label}</dt>
      <dd className="min-w-0 text-right font-medium text-fg">{value}</dd>
    </div>
  );
}

/**
 * Chon cach phat cho tap hien tai.
 *
 * KKPhim tra ve ca link HLS nen dung duoc trinh phat tu build voi day du dieu khien.
 * NguonC chi co link nhung, luc do danh giu iframe cua nguon - khong dep bang
 * nhung it ra van xem duoc.
 */
function Stage({
  movie,
  episodeName,
  m3u8,
  rawM3u8,
  direct,
  subtitles,
  embed,
  startAt,
  poster,
  introEnd,
  onSetIntro,
  onProgress,
  theater,
  onToggleTheater,
  onNext,
  onPrevious,
  episodeLabel,
  nextEpisodeName,
  chapters,
  seekRequest,
  syncCommand,
  onSyncAction,
  canControlPlayback = true,
  disablePreroll = false,
  onPlaybackModeChange,
}: {
  movie: MovieDetail;
  episodeName: string | null;
  m3u8: string | null;
  rawM3u8: string | null;
  direct: string | null;
  subtitles: Subtitle[];
  embed: string | null;
  startAt: number;
  poster: string | null;
  introEnd: number;
  onSetIntro: (seconds: number | null) => void;
  onProgress: (seconds: number, duration: number) => void;
  theater: boolean;
  onToggleTheater: () => void;
  onNext?: () => void;
  onPrevious?: () => void;
  episodeLabel: string | null;
  nextEpisodeName: string | null;
  chapters: Chapter[];
  seekRequest: { at: number; id: number } | null;
  syncCommand?: { id: number; action: "play" | "pause" | "seek"; time: number } | null;
  onSyncAction?: (action: "play" | "pause" | "seek", time: number) => void;
  canControlPlayback?: boolean;
  disablePreroll?: boolean;
  onPlaybackModeChange?: (isEmbedOnly: boolean) => void;
}) {
  const title = `${movie.name}${episodeName ? ` - ${episodeName}` : ""}`;
  const stageKey = `${m3u8 ?? direct ?? ""}|${embed ?? ""}`;

  // Trinh phat tu build (<video> + hls.js) la mac dinh; neu proxy loc QC gap loi,
  // thu fallback an toan ve luong goc roi moi sang iframe da sandbox.
  const [override, setOverride] = useState<{ key: string; mode: "own" | "raw" | "embed" } | null>(
    null,
  );
  const mode = override?.key === stageKey ? override.mode : "own";

  const safeEmbed = useMemo(() => {
    if (!embed) return null;
    try {
      const url = new URL(embed);
      return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
    } catch {
      return null;
    }
  }, [embed]);

  const handleUnplayable = useCallback(() => {
    setOverride((current) => {
      const activeMode = current?.key === stageKey ? current.mode : "own";
      if (activeMode === "own" && rawM3u8 && rawM3u8 !== m3u8) {
        console.warn(`[player] source=${movie.provider} reason=proxy_unplayable fallback=raw_m3u8`);
        return { key: stageKey, mode: "raw" };
      }
      if (safeEmbed) {
        console.warn(`[player] source=${movie.provider} reason=stream_unplayable fallback=embed`);
        return { key: stageKey, mode: "embed" };
      }
      return current;
    });
  }, [stageKey, rawM3u8, m3u8, safeEmbed, movie.provider]);

  const switcher = (m3u8 || direct) && safeEmbed && (
    <button
      type="button"
      onClick={() =>
        setOverride({ key: stageKey, mode: mode === "embed" ? "own" : "embed" })
      }
      className="mt-2 rounded-full bg-chip px-3 py-1.5 text-xs font-medium text-fg transition hover:bg-chip-hover"
    >
      {mode !== "embed"
        ? "Không xem được? Dùng trình phát dự phòng"
        : "Quay lại trình phát RapPhim"}
    </button>
  );

  // Kho rieng khong dong goi HLS ma de nguyen file, nen nguon phat co hai dang.
  const stream = mode === "raw" && rawM3u8 ? rawM3u8 : (m3u8 ?? direct);
  const sourceKind = m3u8 ? "hls" : "file";
  const canFallback = Boolean((m3u8 && rawM3u8 && rawM3u8 !== m3u8 && mode === "own") || safeEmbed);
  const isEmbedOnly = !(stream && (mode !== "embed" || !safeEmbed)) && Boolean(safeEmbed);

  useEffect(() => {
    onPlaybackModeChange?.(isEmbedOnly);
  }, [isEmbedOnly, onPlaybackModeChange]);

  if (stream && (mode !== "embed" || !safeEmbed)) {
    return (
      <div className={theater ? "mx-auto w-full max-w-[1600px]" : ""}>
        <VideoPlayer
          key={stream}
          src={stream}
          sourceKind={sourceKind}
          subtitles={subtitles}
          title={title}
          startAt={startAt}
          onProgress={onProgress}
          theater={theater}
          onToggleTheater={onToggleTheater}
          onNext={onNext}
          onPrevious={onPrevious}
          episodeLabel={episodeLabel}
          nextEpisodeName={nextEpisodeName}
          onUnplayable={canFallback ? handleUnplayable : undefined}
          poster={poster}
          introEnd={introEnd}
          onSetIntro={onSetIntro}
          chapters={chapters}
          seekRequest={seekRequest}
          syncCommand={syncCommand}
          onSyncAction={onSyncAction}
          canControlPlayback={canControlPlayback}
          disablePreroll={disablePreroll}
        />
        {switcher}
      </div>
    );
  }

  if (safeEmbed) {
    return (
      <div className={theater ? "mx-auto w-full max-w-[1600px]" : ""}>
        <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-black">
          <iframe
            key={safeEmbed}
            src={safeEmbed}
            title={title}
            allow={EMBED_IFRAME_CONFIG.allow}
            sandbox={EMBED_IFRAME_CONFIG.sandbox}
            allowFullScreen
            referrerPolicy={EMBED_IFRAME_CONFIG.referrerPolicy}
            className="size-full border-0"
          />
          <button
            type="button"
            onClick={onToggleTheater}
            className="absolute right-3 top-3 rounded-full bg-black/70 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-black/90"
          >
            {theater ? "Chế độ mặc định" : "Chế độ rạp"}
          </button>
        </div>
        {/*
          Nhieu nguon chi-embed (nhu NguonC) dat X-Frame-Options: SAMEORIGIN nen trinh
          duyet TU CHOI hien iframe cua ho tren trang minh - khung phat den thui. Khong
          ep nhung duoc, nen cho duong mo thang o tab moi de van xem duoc.
        */}
        <p className="mt-2 text-center text-xs text-muted">
          Không xem được?{" "}
          <a href={safeEmbed} target="_blank" rel="noreferrer" className="text-fg underline">
            Mở trình phát dự phòng ở tab mới
          </a>{" "}
          — một số máy chủ chặn phát nhúng trực tiếp.
        </p>
        {switcher}
      </div>
    );
  }

  return (
    <div className="grid aspect-video w-full place-items-center rounded-xl bg-black px-6 text-center text-sm text-muted">
      Phim này chưa có tập nào để phát. Bạn có thể thử đổi sang máy chủ khác.
    </div>
  );
}
