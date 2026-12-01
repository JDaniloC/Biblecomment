"use client";

import { createPortal } from "react-dom";
import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAudioPlayer } from "@/contexts/AudioPlayerContext";
import { chapterFromPath } from "@/lib/bible-nav";
import { clonedVoiceName, experimentalVoiceName } from "@/lib/audio/voice-pref";

const RATES = [0.75, 1, 1.25, 1.5, 2];

export function MiniPlayer() {
  const {
    state,
    toggle,
    prevVerse,
    nextVerse,
    setRate,
    stop,
    experimentalMode,
    voicesFor,
    selectVoice,
    playChapter,
    isChapterAvailable,
  } = useAudioPlayer();
  const router = useRouter();
  const reading = chapterFromPath(usePathname());
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  // Hidden until a chapter is engaged.
  if (!mounted || state.abbrev == null || state.chapter == null || state.status === "idle") {
    return null;
  }

  const playHere =
    reading &&
    (reading.abbrev !== state.abbrev || reading.chapter !== state.chapter) &&
    isChapterAvailable(reading.abbrev, reading.chapter)
      ? reading
      : null;
  const verseOnly = state.mode === "verse" && state.currentVerse != null;
  const label = `${state.abbrev.toUpperCase()} ${state.chapter}${verseOnly ? `:${state.currentVerse}` : ""}`;
  const isPlaying = state.isPlaying && state.status !== "error";
  // The player always names a cloned voice, and says when it is one still on trial.
  const trial = experimentalVoiceName(state.voiceId);
  const narrator = clonedVoiceName(state.voiceId);
  const voices = experimentalMode ? voicesFor(state.abbrev, state.chapter) : [];
  const showVoicePicker =
    state.status !== "loading" && state.status !== "error" && voices.some((v) => v.id === state.voiceId);

  const bar = (
    <div
      data-testid="mini-player"
      // z-[45]: below Modal's z-50 (so an open modal's backdrop correctly
      // dims this instead of it painting through), above MobileTabBar's z-40.
      // Below md it joins the tab bar as one block; from md up it floats.
      className="bc-audio-bar fixed inset-x-0 z-[45] bottom-[calc(3.5rem+env(safe-area-inset-bottom)-1px)]
                 md:bottom-0 md:px-3 md:pb-[env(safe-area-inset-bottom)]"
    >
      <div className="bg-white dark:bg-slate-900 border-t border-b border-slate-200 dark:border-slate-700
                      border-b-slate-100 dark:border-b-slate-800
                      md:mx-auto md:max-w-2xl md:rounded-xl md:border md:shadow-lg">
      {/* Reading another chapter than the one engaged: offer to switch to it. */}
      {playHere && (
        <button
          type="button"
          data-testid="mini-player-play-here"
          onClick={() => void playChapter(playHere.abbrev, playHere.chapter)}
          className="block w-full border-b border-slate-100 dark:border-slate-800 px-3 py-1.5 text-xs font-semibold text-brand"
        >
          <span aria-hidden>▶ </span>
          Ouvir este capítulo ({playHere.abbrev.toUpperCase()} {playHere.chapter})
        </button>
      )}
      <div className="flex items-center gap-2 px-3 py-2">
        <button
          type="button"
          aria-label="Versículo anterior"
          data-testid="mini-player-prev"
          onClick={prevVerse}
          className="shrink-0 text-lg px-2 py-1 text-slate-600 dark:text-slate-300"
        >
          ⏮
        </button>
        <button
          type="button"
          aria-label={isPlaying ? "Pausar" : "Tocar"}
          data-testid="mini-player-toggle"
          onClick={toggle}
          className="shrink-0 w-10 h-10 rounded-full bg-brand text-white flex items-center justify-center"
        >
          {isPlaying ? "❚❚" : "▶"}
        </button>
        <button
          type="button"
          aria-label="Próximo versículo"
          data-testid="mini-player-next"
          onClick={nextVerse}
          className="shrink-0 text-lg px-2 py-1 text-slate-600 dark:text-slate-300"
        >
          ⏭
        </button>

        <div className="flex-1 min-w-0">
          {/* Tapping the title takes the page to the chapter currently playing. */}
          <button
            type="button"
            data-testid="mini-player-title"
            aria-label={`Ir para ${label}`}
            onClick={() => router.push(`/verses/${state.abbrev}/${state.chapter}`)}
            className="block w-full text-left"
          >
            <span className="block truncate text-sm font-medium text-slate-800 dark:text-slate-100">
              {label}
            </span>
          </button>
          {showVoicePicker ? (
            <select
              aria-label="Voz da narração"
              data-testid="mini-player-voice"
              value={state.voiceId}
              onChange={(e) => selectVoice(e.target.value)}
              className="block max-w-full truncate text-xs bg-transparent text-slate-500"
            >
              {voices.map((v) => (
                <option key={v.id} value={v.id}>
                  {/* Name first: on a phone only the start of the label fits. */}
                  {experimentalVoiceName(v.id) ? `${v.name} · experimental` : `${v.name} · padrão`}
                </option>
              ))}
            </select>
          ) : (
            <span data-testid="mini-player-subtitle" className="block truncate text-xs text-slate-500">
              {state.status === "loading"
                ? "Carregando…"
                : state.status === "error"
                  ? "Erro ao tocar"
                  : trial
                    ? `Voz experimental: ${trial}`
                    : [verseOnly ? "Versículo narrado" : "Bíblia narrada", narrator].filter(Boolean).join(" · ")}
            </span>
          )}
        </div>

        <select
          aria-label="Velocidade"
          data-testid="mini-player-rate"
          value={state.rate}
          onChange={(e) => setRate(Number(e.target.value))}
          className="shrink-0 text-sm bg-transparent border border-slate-300 dark:border-slate-600 rounded px-1 py-0.5"
        >
          {RATES.map((r) => (
            <option key={r} value={r}>{r}×</option>
          ))}
        </select>

        <button type="button" aria-label="Fechar player" data-testid="mini-player-close" onClick={stop}
                className="shrink-0 text-slate-400 px-1">✕</button>
      </div>
      </div>
    </div>
  );

  return createPortal(bar, document.body);
}
