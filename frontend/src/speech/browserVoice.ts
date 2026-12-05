import { aborted, type Engine } from "./engine";
import { splitSentences } from "./sentences";

/** The voices built into the browser and operating system (Web Speech API). Free, instant, offline. */
export const browserSpeechSupported = () => typeof window !== "undefined" && "speechSynthesis" in window;

/** English voices first, then everything else; the browser's default voice leads its group. */
export function sortVoices(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice[] {
  const english = (v: SpeechSynthesisVoice) => v.lang.toLowerCase().startsWith("en");
  return [...voices].sort(
    (a, b) => Number(english(b)) - Number(english(a)) || Number(b.default) - Number(a.default) || a.name.localeCompare(b.name),
  );
}

function speakOne(text: string, voice: SpeechSynthesisVoice | undefined, rate: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = rate;
    if (voice) {
      utterance.voice = voice;
      utterance.lang = voice.lang;
    }
    const stop = () => {
      speechSynthesis.cancel();
      reject(aborted());
    };
    signal.addEventListener("abort", stop, { once: true });
    utterance.onend = () => {
      signal.removeEventListener("abort", stop);
      resolve();
    };
    utterance.onerror = (event) => {
      signal.removeEventListener("abort", stop);
      if (signal.aborted || event.error === "interrupted" || event.error === "canceled") reject(aborted());
      else reject(new Error(`The browser voice stopped: ${event.error}`));
    };
    speechSynthesis.speak(utterance);
  });
}

export const browserEngine: Engine = {
  async speak(text, { rate, voice }, signal) {
    if (signal.aborted) throw aborted();
    const chosen = speechSynthesis.getVoices().find((v) => v.voiceURI === voice);
    // Clear anything left over (Chrome can get stuck after a tab is backgrounded).
    if (speechSynthesis.speaking || speechSynthesis.pending) speechSynthesis.cancel();
    for (const piece of splitSentences(text)) {
      if (signal.aborted) throw aborted();
      await speakOne(piece, chosen, rate, signal);
    }
  },
};
