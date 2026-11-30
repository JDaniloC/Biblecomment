"use client";

import { useEffect, useState } from "react";
import { useAudioPlayer } from "@/contexts/AudioPlayerContext";

/**
 * The chapter's "start listening" bar, on every screen size, pinned to the same
 * bottom slot the MiniPlayer uses once engaged: while reading a chapter with
 * narration there is always an audio bar in sight.
 */
export function ChapterListenBar({ abbrev, chapter }: { abbrev: string; chapter: number }) {
  const { isChapterAvailable, playChapter, state } = useAudioPlayer();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  // MiniPlayer owns this slot once anything is engaged, for any chapter.
  if (!mounted || state.status !== "idle" || !isChapterAvailable(abbrev, chapter)) {
    return null;
  }

  return (
    <div
      data-testid="chapter-listen-bar"
      // z-[45]: below Modal's z-50 (so an open modal's backdrop correctly
      // dims this instead of it painting through), above MobileTabBar's z-40.
      // Below md it joins the MobileTabBar as one block (covering the tab bar's top
      // border, see globals.css .bc-audio-bar); from md up it floats at the bottom.
      className="bc-audio-bar fixed inset-x-0 z-[45] bottom-[calc(3.5rem+env(safe-area-inset-bottom)-1px)]
                 md:bottom-0 md:px-3 md:pb-[env(safe-area-inset-bottom)]"
    >
      <button
        type="button"
        data-testid="chapter-listen-bar-button"
        aria-label="Ouvir este capítulo"
        onClick={() => playChapter(abbrev, chapter)}
        className="w-full flex items-center justify-center gap-2 px-3 py-2.5 text-sm font-medium text-brand
                   bg-white dark:bg-slate-900 border-t border-b border-slate-200 dark:border-slate-700
                   border-b-slate-100 dark:border-b-slate-800
                   md:mx-auto md:max-w-2xl md:rounded-t-xl md:border md:shadow-lg"
      >
        <span aria-hidden>▶</span>
        Ouvir este capítulo
      </button>
    </div>
  );
}
