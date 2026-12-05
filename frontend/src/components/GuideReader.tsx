import { useEffect, useMemo, useRef, useState } from "react";
import { browserEngine, browserSpeechSupported, sortVoices } from "../speech/browserVoice";
import { DOWNLOAD_MB, isDownloaded, natural, naturalSupported, removeDownload, type LoadState } from "../speech/natural";
import { loadSettings, NATURAL_VOICES, RATES, saveSettings, type VoiceSettings } from "../speech/settings";
import { useReader } from "../speech/useReader";
import { Markdown, speechParts } from "./Markdown";

const mb = (bytes: number) => Math.round(bytes / 1_000_000);

function useBrowserVoices() {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  useEffect(() => {
    if (!browserSpeechSupported()) return;
    const synth = window.speechSynthesis;
    const update = () => setVoices(sortVoices(synth.getVoices()));
    update();
    synth.addEventListener("voiceschanged", update);
    return () => synth.removeEventListener("voiceschanged", update);
  }, []);
  return voices;
}

function useNaturalState() {
  const [state, setState] = useState<LoadState>(natural.loadState);
  const [cached, setCached] = useState<boolean | null>(null);
  useEffect(() => natural.subscribe(setState), []);
  useEffect(() => {
    let live = true;
    isDownloaded().then((yes) => live && setCached(yes));
    return () => {
      live = false;
    };
  }, [state.status]);
  return { state, cached };
}

/** The study guide, with a player that reads it aloud and highlights the part being read. */
export function GuideReader({ text }: { text: string }) {
  const parts = useMemo(() => speechParts(text), [text]);
  const [settings, setSettings] = useState<VoiceSettings>(loadSettings);
  const voices = useBrowserVoices();
  const { state: naturalState, cached } = useNaturalState();
  const article = useRef<HTMLElement>(null);

  const hasBrowser = browserSpeechSupported();
  const hasNatural = naturalSupported();
  const useNatural = settings.engine === "natural" && hasNatural;
  const engine = useNatural ? natural : browserEngine;
  const options = { rate: settings.rate, voice: useNatural ? settings.naturalVoice : settings.browserVoice };
  const reader = useReader(parts, engine, options);
  const ready = useNatural ? naturalState.status === "ready" : hasBrowser;

  function update(change: Partial<VoiceSettings>) {
    const next = { ...settings, ...change };
    setSettings(next);
    saveSettings(next);
  }

  // Already downloaded on an earlier visit: start it up from the cache, no network needed.
  useEffect(() => {
    if (useNatural && cached && naturalState.status === "absent") natural.load();
  }, [useNatural, cached, naturalState.status]);

  // Keep the part being read on screen.
  useEffect(() => {
    if (reader.index < 0) return;
    const el = article.current?.querySelector<HTMLElement>(`[data-part="${reader.index}"]`);
    if (!el?.scrollIntoView) return;
    const box = el.getBoundingClientRect();
    if (box.top >= 80 && box.bottom <= window.innerHeight - 40) return;
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ block: "center", behavior: still ? "auto" : "smooth" });
  }, [reader.index]);

  function playOrPause() {
    if (reader.status === "playing") return reader.pause();
    if (useNatural) natural.unlock(); // must happen inside the click, for Safari and iOS
    reader.play();
  }

  async function remove() {
    reader.stop();
    // Switch away first, or the player would start loading the model again.
    update({ engine: "browser" });
    await removeDownload();
  }

  const englishVoices = voices.filter((v) => v.lang.toLowerCase().startsWith("en"));
  const shownVoices = englishVoices.length ? englishVoices : voices;
  const where = reader.index >= 0 ? `Part ${reader.index + 1} of ${parts.length}` : `${parts.length} parts`;
  const downloading = naturalState.status === "downloading" ? naturalState : null;

  return (
    <>
      <section className={`sheet reader${reader.status === "idle" ? "" : " reader--active"}`} aria-label="Read aloud">
        <div className="reader__controls">
          <button type="button" className="button primary" onClick={playOrPause} disabled={!ready || !parts.length}>
            {reader.status === "playing" ? "Pause" : reader.status === "paused" ? "Resume" : "Read aloud"}
          </button>
          <button type="button" className="button small" onClick={reader.back} disabled={reader.index <= 0}>
            Back
          </button>
          <button
            type="button"
            className="button small"
            onClick={reader.next}
            disabled={reader.index < 0 || reader.index >= parts.length - 1}
          >
            Next
          </button>
          <button type="button" className="button small" onClick={reader.stop} disabled={reader.status === "idle"}>
            Stop
          </button>
          <span className="reader__where" aria-live="polite">
            {where}
          </span>
        </div>

        <div className="reader__settings">
          <fieldset className="reader__engine">
            <legend>Voice</legend>
            <label>
              <input
                type="radio"
                name="reader-engine"
                checked={!useNatural}
                disabled={!hasBrowser}
                onChange={() => update({ engine: "browser" })}
              />{" "}
              Built-in
            </label>
            <label>
              <input
                type="radio"
                name="reader-engine"
                checked={useNatural}
                disabled={!hasNatural}
                onChange={() => update({ engine: "natural" })}
              />{" "}
              Natural
            </label>
          </fieldset>
          {useNatural ? (
            <label>
              <span>Speaker</span>
              <select value={settings.naturalVoice} onChange={(e) => update({ naturalVoice: e.target.value })}>
                {NATURAL_VOICES.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            hasBrowser && (
              <label>
                <span>Speaker</span>
                <select value={settings.browserVoice} onChange={(e) => update({ browserVoice: e.target.value })}>
                  <option value="">Default</option>
                  {shownVoices.map((v) => (
                    <option key={v.voiceURI} value={v.voiceURI}>
                      {v.name}
                    </option>
                  ))}
                </select>
              </label>
            )
          )}
          <label>
            <span>Speed</span>
            <select value={settings.rate} onChange={(e) => update({ rate: Number(e.target.value) })}>
              {RATES.map((r) => (
                <option key={r} value={r}>
                  {r}×
                </option>
              ))}
            </select>
          </label>
        </div>

        {!hasBrowser && !useNatural && (
          <p className="hint">This browser has no built-in voices. Try the natural voice instead.</p>
        )}

        {useNatural && naturalState.status !== "ready" && (
          <div className="reader__natural">
            {downloading ? (
              <>
                <p>
                  {cached
                    ? "Starting the natural voice…"
                    : downloading.total
                      ? `Downloading the natural voice: ${mb(downloading.loaded)} of ${mb(downloading.total)} MB`
                      : "Starting the download…"}
                </p>
                <progress
                  aria-label="Natural voice download"
                  max={downloading.total || 1}
                  value={downloading.total ? downloading.loaded : undefined}
                />
              </>
            ) : cached === false || naturalState.status === "error" ? (
              <>
                <p>
                  The natural voice sounds much more like a real person. It runs on this device, so nothing you study
                  is sent anywhere. It's a one-time download of about {DOWNLOAD_MB} MB, best on Wi-Fi. After that it
                  works offline.
                </p>
                {naturalState.status === "error" && (
                  <p className="error" role="alert">
                    The download didn't finish: {naturalState.message}
                  </p>
                )}
                <div className="reader__natural-actions">
                  <button type="button" className="button primary small" onClick={() => natural.load()}>
                    {naturalState.status === "error" ? "Try again" : `Download natural voice (${DOWNLOAD_MB} MB)`}
                  </button>
                  {hasBrowser && (
                    <button type="button" className="link-button" onClick={() => update({ engine: "browser" })}>
                      Keep the built-in voice
                    </button>
                  )}
                </div>
              </>
            ) : (
              <p>Starting the natural voice…</p>
            )}
          </div>
        )}

        {useNatural && naturalState.status === "ready" && (
          <p className="reader__note">
            Natural voice downloaded. The first sentence takes a moment to prepare.{" "}
            <button type="button" className="link-button" onClick={remove}>
              Remove it ({DOWNLOAD_MB} MB)
            </button>
          </p>
        )}

        {reader.error && (
          <p className="error" role="alert">
            {reader.error}
          </p>
        )}
      </section>

      <article className="sheet guide" aria-label="Study guide" ref={article}>
        <Markdown text={text} active={reader.index >= 0 ? reader.index : undefined} />
      </article>
    </>
  );
}
