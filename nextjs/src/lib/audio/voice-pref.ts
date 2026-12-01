// Voice preference, following the localStorage convention of src/lib/haptic.ts.
// 1 voice in v1 (no UI selector), but everything is keyed by voiceId so a second
// voice only needs the selector wired in.
const VOICE_KEY = "bc:voice";
const EXPERIMENTAL_KEY = "bc:experimental";

/** The cloned voices, in the order the player offers them. */
export const CLONED_VOICES: readonly { id: string; name: string }[] = [
  { id: "lucas-clone", name: "Lucas" },
  { id: "matheus-clone", name: "Matheus" },
  { id: "jessica-clone", name: "Jéssica" },
];

/**
 * The standard narrator, for every visitor, wherever he has the chapter: there he takes
 * the default voice's place (the owner, 2026-12-01). The default voice keeps the rest.
 */
export const STANDARD_VOICE_ID = "lucas-clone";

/**
 * The voices still on trial, heard only with "Modo experimental" on (/profile →
 * Configurações). A voice with no manifest in the bucket is simply never offered.
 */
export const EXPERIMENTAL_VOICES = CLONED_VOICES.filter((v) => v.id !== STANDARD_VOICE_ID);

/** The speaker's name for a cloned voice, null for any other voice. */
export function clonedVoiceName(voiceId: string): string | null {
  return CLONED_VOICES.find((v) => v.id === voiceId)?.name ?? null;
}

/** The speaker's name for a voice on trial, null for the standard and default ones. */
export function experimentalVoiceName(voiceId: string): string | null {
  return EXPERIMENTAL_VOICES.find((v) => v.id === voiceId)?.name ?? null;
}

export const DEFAULT_VOICE_ID =
  process.env.NEXT_PUBLIC_AUDIO_VOICE_ID || "pt-BR-AntonioNeural";

export function getVoiceId(): string {
  if (typeof window === "undefined") return DEFAULT_VOICE_ID;
  try {
    return window.localStorage?.getItem(VOICE_KEY) || DEFAULT_VOICE_ID;
  } catch {
    return DEFAULT_VOICE_ID;
  }
}

export function setVoiceId(voiceId: string): void {
  if (typeof window === "undefined") return;
  try {
    if (voiceId && voiceId !== DEFAULT_VOICE_ID) {
      window.localStorage?.setItem(VOICE_KEY, voiceId);
    } else {
      window.localStorage?.removeItem(VOICE_KEY);
    }
  } catch {
    /* ignore quota/availability errors, same as haptic.ts */
  }
}

/** Off unless this device turned it on. */
export function isExperimentalMode(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage?.getItem(EXPERIMENTAL_KEY) === "1";
  } catch {
    return false;
  }
}

const EXPERIMENTAL_EVENT = "bc:experimental-change";

export function setExperimentalMode(on: boolean): void {
  if (typeof window === "undefined") return;
  try {
    if (on) {
      window.localStorage?.setItem(EXPERIMENTAL_KEY, "1");
    } else {
      window.localStorage?.removeItem(EXPERIMENTAL_KEY);
    }
  } catch {
    /* ignore quota/availability errors, same as haptic.ts */
  }
  window.dispatchEvent?.(new Event(EXPERIMENTAL_EVENT));
}

const PREFERRED_KEY = "bc:experimental-voice";

/** The voice picked in the player on this device; null until one is, or if it no longer exists. */
export function getPreferredVoice(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const id = window.localStorage?.getItem(PREFERRED_KEY);
    if (!id) return null;
    return id === DEFAULT_VOICE_ID || clonedVoiceName(id) ? id : null;
  } catch {
    return null;
  }
}

export function setPreferredVoice(voiceId: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage?.setItem(PREFERRED_KEY, voiceId);
  } catch {
    /* ignore quota/availability errors, same as haptic.ts */
  }
  window.dispatchEvent?.(new Event(EXPERIMENTAL_EVENT));
}

/**
 * The voices to try for a chapter, best first. Whatever is chosen, the fallback is the
 * standard narration (Lucas, then the default voice), never another voice on trial.
 */
export function narrationOrder(experimental: boolean, preferred: string | null, defaultVoiceId: string): string[] {
  const standard = [STANDARD_VOICE_ID, defaultVoiceId];
  if (!experimental) return standard;
  if (!preferred) return [STANDARD_VOICE_ID, ...EXPERIMENTAL_VOICES.map((v) => v.id), defaultVoiceId];
  // A choice of the default voice holds only where it is still offered: see narratorsOf.
  if (preferred === defaultVoiceId || preferred === STANDARD_VOICE_ID) return standard;
  return [preferred, ...standard];
}

/** The voices offered for a chapter, the standard one first. `has` says who has it. */
export function narratorsOf(experimental: boolean, defaultVoiceId: string, has: (voiceId: string) => boolean): string[] {
  const standard = has(STANDARD_VOICE_ID) ? STANDARD_VOICE_ID : defaultVoiceId;
  const trial = experimental ? EXPERIMENTAL_VOICES.map((v) => v.id) : [];
  return [standard, ...trial].filter(has);
}

/**
 * For useSyncExternalStore: fires on a change of the mode or of the chosen voice,
 * in this tab or another one.
 */
export function subscribeExperimentalMode(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(EXPERIMENTAL_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(EXPERIMENTAL_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}
