"use client";

import { createPortal } from "react-dom";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAudioPlayer } from "@/contexts/AudioPlayerContext";
import { experimentalVoiceName } from "@/lib/audio/voice-pref";

const RATES = [0.75, 1, 1.25, 1.5, 2];

export function MiniPlayer() {
  const { state, toggle, prevVerse, nextVerse, setRate, stop, experimentalMode, voicesFor, selectVoice } =
    useAudioPlayer();
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  // Hidden until a chapter is engaged.
  if (!mounted || state.abbrev == null || state.chapter == null || state.status === "idle") {
    return null;
  }

  const verseOnly = state.mode === "verse" && state.currentVerse != null;
  const label = `${state.abbrev.toUpperCase()} ${state.chapter}${verseOnly ? `:${state.currentVerse}` : ""}`;
  const isPlaying = state.isPlaying && state.status !== "error";
  // A cloned voice says so, so nobody takes it for the regular narrator.
  const clone = experimentalVoiceName(state.voiceId);
  const voices = experimentalMode ? voicesFor(state.abbrev, state.chapter) : [];
  const showVoicePicker =
    state.status !== "loading" && state.status !== "error" && voices.some((v) => v.id === state.voiceId);

  const bar = (
    <div
      data-testid="mini-player"
      // z-[45]: below Modal's z-50 (so an open modal's backdrop correctly
      // dims this instead of it painting through), above MobileTabBar's z-40.
      className="fixed inset-x-0 z-[45] px-3 pb-[env(safe-area-inset-bottom)]
                 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] md:bottom-0"
    >
      <div className="mx-auto max-w-2xl flex items-center gap-2 rounded-t-xl md:rounded-xl
                      bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700
                      shadow-lg px-3 py-2">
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
                  : clone
                    ? `Voz experimental: ${clone}`
                    : verseOnly
                      ? "Versículo narrado"
                      : "Bíblia narrada"}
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
  );

  return createPortal(bar, document.body);
}
