"use client";

import { useCallback, useMemo, useState, type FormEvent } from "react";

import { useViewerSession } from "@/components/auth/ViewerSessionProvider";
import { TrashIcon } from "@/components/ui/icons";
import { scopedKey, useLocalStorage, useStorageScope } from "@/lib/browser-store";
import { relativeTime } from "@/lib/format";
import { AVATAR_COLORS, avatarClass, initialOf, type AvatarColorId } from "@/lib/profile";

interface MovieComment {
  id: string;
  authorId: string;
  authorName: string;
  authorColor: AvatarColorId;
  text: string;
  createdAt: string;
}

interface MovieCommentsProps {
  movieProvider: string;
  movieSlug: string;
}

const MAX_COMMENT_LENGTH = 500;
const EMPTY_COMMENTS: MovieComment[] = [];

function normalizeAvatarColor(raw: unknown): AvatarColorId {
  if (typeof raw === "string" && AVATAR_COLORS.some((item) => item.id === raw)) {
    return raw as AvatarColorId;
  }
  return "brand";
}

function parseComments(raw: unknown): MovieComment[] | null {
  if (!Array.isArray(raw)) return null;
  const out: MovieComment[] = [];
  for (const item of raw) {
    if (typeof item !== "object" || item === null) continue;
    const entry = item as Partial<MovieComment>;
    if (
      typeof entry.id !== "string" ||
      typeof entry.authorName !== "string" ||
      typeof entry.text !== "string" ||
      typeof entry.createdAt !== "string"
    ) {
      continue;
    }
    out.push({
      id: entry.id,
      authorId: typeof entry.authorId === "string" ? entry.authorId : "guest",
      authorName: entry.authorName,
      authorColor: normalizeAvatarColor(entry.authorColor),
      text: entry.text,
      createdAt: entry.createdAt,
    });
  }
  return out;
}

/**
 * Binh luan cuc bo theo tung bo phim tren trinh duyet (localStorage theo pham vi phien).
 */
export function MovieComments({ movieProvider, movieSlug }: MovieCommentsProps) {
  const { user } = useViewerSession();
  const scope = useStorageScope();
  const storageKey = useMemo(
    () => scopedKey(`comments.${movieProvider}:${movieSlug}`, scope),
    [movieProvider, movieSlug, scope],
  );

  const [comments, setComments] = useLocalStorage<MovieComment[]>(
    storageKey,
    EMPTY_COMMENTS,
    parseComments,
  );
  const [draft, setDraft] = useState("");

  const authorId = user?.id ?? "guest";
  const authorName = user?.name?.trim() || "Khách";
  const authorColor = normalizeAvatarColor(user?.color);

  const handleSubmit = useCallback(
    (event: FormEvent) => {
      event.preventDefault();
      const clean = draft.trim().slice(0, MAX_COMMENT_LENGTH);
      if (!clean) return;

      const nextComment: MovieComment = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        authorId,
        authorName,
        authorColor,
        text: clean,
        createdAt: new Date().toISOString(),
      };

      setComments((prev) => [nextComment, ...prev].slice(0, 100));
      setDraft("");
    },
    [draft, authorId, authorName, authorColor, setComments],
  );

  const handleDelete = useCallback(
    (commentId: string) => {
      setComments((prev) => prev.filter((item) => item.id !== commentId));
    },
    [setComments],
  );

  return (
    <section className="mt-5 rounded-2xl border border-border bg-surface/80 p-4 sm:p-5">
      <div className="mb-4 flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-fg">
          Bình luận
          {comments.length > 0 && (
            <span className="ml-2 text-xs font-normal text-muted">({comments.length})</span>
          )}
        </h2>
        <span className="text-[11px] text-muted">Lưu trên trình duyệt</span>
      </div>

      <form onSubmit={handleSubmit} className="mb-5 space-y-2.5">
        <div className="flex items-start gap-3">
          <span
            aria-hidden="true"
            className={`grid size-8 shrink-0 place-items-center rounded-full text-xs font-bold ${avatarClass(authorColor)}`}
          >
            {initialOf(authorName)}
          </span>
          <div className="min-w-0 flex-1">
            <textarea
              rows={2}
              maxLength={MAX_COMMENT_LENGTH}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={`Viết bình luận với tên ${authorName}...`}
              aria-label="Nội dung bình luận"
              className="w-full resize-y rounded-xl border border-border bg-canvas/50 px-3.5 py-2.5 text-sm text-fg placeholder:text-muted focus:border-brand focus:outline-none"
            />
            <div className="mt-2 flex items-center justify-between gap-3">
              <span className="text-[11px] text-muted">
                {draft.length}/{MAX_COMMENT_LENGTH}
              </span>
              <button
                type="submit"
                disabled={!draft.trim()}
                className="h-8 rounded-full bg-brand px-4 text-xs font-bold text-brand-fg transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
              >
                Gửi bình luận
              </button>
            </div>
          </div>
        </div>
      </form>

      {comments.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-xs text-muted">
          Chưa có bình luận nào. Hãy là người đầu tiên chia sẻ cảm nhận về bộ phim này!
        </p>
      ) : (
        <ul className="space-y-3">
          {comments.map((comment) => {
            const timeLabel = relativeTime(comment.createdAt);
            const canDelete = comment.authorId === authorId;
            return (
              <li
                key={comment.id}
                className="flex items-start gap-3 rounded-xl border border-border/70 bg-canvas/35 p-3"
              >
                <span
                  aria-hidden="true"
                  className={`grid size-8 shrink-0 place-items-center rounded-full text-xs font-bold ${avatarClass(comment.authorColor)}`}
                >
                  {initialOf(comment.authorName)}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-baseline gap-2">
                      <span className="truncate text-xs font-semibold text-fg">
                        {comment.authorName}
                      </span>
                      {timeLabel && (
                        <span className="shrink-0 text-[11px] text-muted">{timeLabel}</span>
                      )}
                    </div>
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => handleDelete(comment.id)}
                        aria-label="Xoá bình luận"
                        title="Xoá bình luận"
                        className="shrink-0 rounded-lg p-1 text-muted transition hover:bg-surface-hover hover:text-fg"
                      >
                        <TrashIcon width={14} height={14} />
                      </button>
                    )}
                  </div>
                  <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-fg/90">
                    {comment.text}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
