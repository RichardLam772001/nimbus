export interface SpeakOptions {
  rate: number;
  voice: string;
}

/** Something that can read text out loud. */
export interface Engine {
  /** Speak the text. Resolves when finished; rejects with an AbortError if the signal fires. */
  speak(text: string, options: SpeakOptions, signal: AbortSignal): Promise<void>;
  /** Start getting ready to speak this text next, if the engine benefits from it. */
  prepare?(text: string, options: SpeakOptions): void;
}

export function aborted(): DOMException {
  return new DOMException("Stopped", "AbortError");
}

export function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}
