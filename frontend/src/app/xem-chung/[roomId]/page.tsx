import Link from "next/link";

import { WatchRoomClient } from "@/components/room/WatchRoomClient";
import { ErrorState } from "@/components/ui/States";
import { MovieDescription } from "@/components/watch/MovieDescription";
import { api, ApiRequestError, errorMessage, isUnreachable, safe } from "@/lib/api";
import { fetchRoomPublicInfoServer, RoomApiError } from "@/lib/room";
import type { MovieDetail, MovieSummary } from "@/lib/types";

export const dynamic = "force-dynamic";

type RoomRouteProps = { params: Promise<{ roomId: string }> };

export async function generateMetadata({ params }: RoomRouteProps) {
  const roomId = (await params).roomId.trim().toUpperCase();
  return {
    title: `Phòng xem chung ${roomId}`,
  };
}

export default async function WatchRoomPage({ params }: RoomRouteProps) {
  const rawRoomId = (await params).roomId;
  const roomId = rawRoomId.trim().toUpperCase();

  let roomInfo = null;
  let roomFailure: string | null = null;
  let roomUnreachable = false;

  try {
    roomInfo = await fetchRoomPublicInfoServer(roomId);
  } catch (error) {
    roomFailure = error instanceof RoomApiError ? error.message : errorMessage(error);
    roomUnreachable = error instanceof RoomApiError ? error.status === 503 : isUnreachable(error);
  }

  if (roomFailure) {
    return (
      <div className="px-4 py-16 sm:px-6">
        <ErrorState message={roomFailure} unreachable={roomUnreachable} />
      </div>
    );
  }

  if (!roomInfo) {
    return (
      <div className="px-5 py-20 text-center sm:px-8">
        <div className="mx-auto max-w-md rounded-2xl border border-border bg-surface/80 p-6">
          <h1 className="text-lg font-bold text-fg">Không tìm thấy phòng {roomId}</h1>
          <p className="mt-2 text-sm text-muted">
            Mã phòng không đúng hoặc phòng đã tự đóng sau thời gian không hoạt động.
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

  let movie: MovieDetail | null = null;
  let failure: string | null = null;
  let unreachable = false;

  try {
    movie = await api.detail(roomInfo.movieSlug, roomInfo.provider);
  } catch (error) {
    failure = error instanceof ApiRequestError ? error.message : errorMessage(error);
    unreachable = isUnreachable(error);
  }

  if (!movie) {
    return (
      <div className="px-4 py-16 sm:px-6">
        <ErrorState
          message={failure ?? "Không tải được thông tin phim cho phòng này."}
          unreachable={unreachable}
        />
      </div>
    );
  }

  const relatedParams = { limit: 12, provider: roomInfo.provider } as const;
  const primaryCategory = movie.categories[0];
  const relatedPage = primaryCategory
    ? await safe(api.listByCategory(primaryCategory.slug, relatedParams), null)
    : null;
  let relatedMovies: MovieSummary[] = (relatedPage?.items ?? [])
    .filter((item) => item.slug !== movie.slug)
    .slice(0, 8);
  if (relatedMovies.length === 0) {
    const latestPage = await safe(api.latest(relatedParams), null);
    relatedMovies = (latestPage?.items ?? [])
      .filter((item) => item.slug !== movie.slug)
      .slice(0, 8);
  }

  return (
    <WatchRoomClient
      roomId={roomInfo.roomId}
      initialPublicInfo={roomInfo}
      movie={movie}
      initialRelated={relatedMovies}
    >
      <MovieDescription movie={movie} />
    </WatchRoomClient>
  );
}
