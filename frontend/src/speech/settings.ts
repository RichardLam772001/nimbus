/**
 * Read-aloud preferences, kept in their own localStorage key so they never touch
 * study progress. Unknown or broken values fall back to defaults.
 */
export type EngineName = "browser" | "natural";

export interface VoiceSettings {
  engine: EngineName;
  /** Speaking speed, 1 = normal. */
  rate: number;
  /** voiceURI of the browser voice; empty means the browser's default. */
  browserVoice: string;
  /** Kokoro voice id. */
  naturalVoice: string;
}

export const SETTINGS_KEY = "nimbus.readaloud";
export const RATES = [0.75, 1, 1.25, 1.5, 1.75, 2];

/** The best-rated English Kokoro voices. */
export const NATURAL_VOICES: { id: string; label: string }[] = [
  { id: "af_heart", label: "Heart (American)" },
  { id: "af_bella", label: "Bella (American)" },
  { id: "af_nicole", label: "Nicole (American, soft)" },
  { id: "am_michael", label: "Michael (American)" },
  { id: "am_fenrir", label: "Fenrir (American)" },
  { id: "bf_emma", label: "Emma (British)" },
  { id: "bm_george", label: "George (British)" },
  { id: "bm_fable", label: "Fable (British)" },
];

export const DEFAULTS: VoiceSettings = { engine: "browser", rate: 1, browserVoice: "", naturalVoice: "af_heart" };

export function loadSettings(): VoiceSettings {
  let raw: Record<string, unknown> = {};
  try {
    const parsed = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "{}");
    if (parsed && typeof parsed === "object") raw = parsed;
  } catch {
    // Unreadable: use the defaults.
  }
  return {
    engine: raw.engine === "natural" ? "natural" : "browser",
    rate: typeof raw.rate === "number" && RATES.includes(raw.rate) ? raw.rate : DEFAULTS.rate,
    browserVoice: typeof raw.browserVoice === "string" ? raw.browserVoice : DEFAULTS.browserVoice,
    naturalVoice: NATURAL_VOICES.some((v) => v.id === raw.naturalVoice) ? (raw.naturalVoice as string) : DEFAULTS.naturalVoice,
  };
}

export function saveSettings(settings: VoiceSettings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Private mode or full storage: the choice lasts for this visit only.
  }
}
