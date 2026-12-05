import { useEffect, useMemo, useRef, useState } from "react";
import { browserEngine, browserSpeechSupported, sortVoices } from "../speech/browserVoice";
import { DOWNLOAD_MB, isDownloaded, natural, naturalSupported, removeDownload, type LoadState } from "../speech/natural";
import { loadSettings, NATURAL_VOICES, RATES, saveSettings, type VoiceSettings } from "../speech/settings";
import { useReader } from "../speech/useReader";
import { api } from "../api";
import type { Cat } from "../types";
import { GuideSections } from "./GuideSections";
import { guideSections, parseMarkdown, speechParts } from "./Markdown";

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

/** The unlocked cats, who take turns cheering at the end of each section. */
function useGuideCats() {
  const [cats, setCats] = useState<Pick<Cat, "key" | "name">[]>([{ key: "nimbus", name: "Nimbus" }]);
  useEffect(() => {
    let live = true;
    api
      .cats()
      .then(({ cats, progress }) => {
        const unlocked = cats.filter((c) => c.unlocked);
        // The cat being fed goes first.
        unlocked.sort((a, b) => Number(b.key === progress.active_cat) - Number(a.key === progress.active_cat));
        if (live && unlocked.length) setCats(unlocked);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  return cats;
}

/** The study guide, with a player that reads it aloud and highlights the part being read. */
export function GuideReader({ text }: { text: string }) {
  const parts = useMemo(() => speechParts(text), [text]);
  const { intro, sections } = useMemo(() => guideSections(parseMarkdown(text)), [text]);
  const [collapsed, setCollapsed] = useState<Set<number>>(new Set());
  const [finished, setFinished] = useState<Record<number, number>>({});
  const cats = useGuideCats();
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

  // Once the natural voice is ready, quietly make the start of every section, so
  // Play starts at once wherever it's pressed.
  const voiceKey = `${settings.naturalVoice}|${settings.rate}`;
  useEffect(() => {
    if (!useNatural || naturalState.status !== "ready") return;
    const openings = new Set<number>();
    for (let i = 0; i < Math.min(2, parts.length); i++) openings.add(i);
    for (const s of sections) {
      openings.add(s.start);
      if (s.parts > 1) openings.add(s.start + 1);
    }
    natural.warm(
      [...openings].sort((a, b) => a - b).map((i) => parts[i]),
      { rate: settings.rate, voice: settings.naturalVoice },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [useNatural, naturalState.status, parts, sections, voiceKey]);

  // Already downloaded on an earlier visit: start it up from the cache, no network needed.
  useEffect(() => {
    if (useNatural && cached && naturalState.status === "absent") natural.load();
  }, [useNatural, cached, naturalState.status]);

  const sectionOf = (part: number) => sections.findIndex((s) => part >= s.start && part < s.start + s.parts);
  // The section played on its own, if one is: reading stops at its last part.
  const playingSection =
    reader.status !== "idle" && reader.end !== null ? sections.findIndex((s) => s.start + s.parts - 1 === reader.end) : -1;

  function toggle(section: number) {
    setCollapsed((old) => {
      const next = new Set(old);
      if (next.has(section)) next.delete(section);
      else next.add(section);
      return next;
    });
  }

  function playSection(section: number) {
    const s = sections[section];
    if (useNatural) natural.unlock();
    setCollapsed((old) => {
      const next = new Set(old);
      next.delete(section);
      return next;
    });
    reader.playRange(s.start, s.start + s.parts - 1);
  }

  // Open a folded section when reading reaches it, and cheer when a section is read to the end.
  const previous = useRef(-1);
  useEffect(() => {
    const was = previous.current;
    previous.current = reader.index;
    const now = reader.index >= 0 ? sectionOf(reader.index) : -1;
    const before = was >= 0 ? sectionOf(was) : -1;
    if (now >= 0 && now !== before && collapsed.has(now)) toggle(now);
    const s = sections[before];
    const readToEnd = s && was === s.start + s.parts - 1 && (reader.index > was || (reader.index < 0 && reader.status === "idle"));
    if (readToEnd) setFinished((f) => ({ ...f, [before]: (f[before] ?? 0) + 1 }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reader.index]);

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
  const current = reader.index >= 0 ? sections[sectionOf(reader.index)] : undefined;
  const where =
    reader.index < 0
      ? `${parts.length} parts`
      : playingSection >= 0 && current
        ? `Part ${reader.index - current.start + 1} of ${current.parts} in this section`
        : `Part ${reader.index + 1} of ${parts.length}`;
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
            disabled={reader.index < 0 || reader.index >= (reader.end ?? parts.length - 1)}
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
        {sections.length > 1 && (
          <div className="guide__fold">
            <button type="button" className="link-button" onClick={() => setCollapsed(new Set(sections.map((_, i) => i)))}>
              Collapse all
            </button>
            <button type="button" className="link-button" onClick={() => setCollapsed(new Set())}>
              Expand all
            </button>
          </div>
        )}
        <GuideSections
          intro={intro}
          sections={sections}
          active={reader.index >= 0 ? reader.index : undefined}
          collapsed={collapsed}
          onToggle={toggle}
          playing={playingSection >= 0 ? playingSection : null}
          onPlay={playSection}
          onStop={reader.stop}
          cats={cats}
          finished={finished}
        />
      </article>
    </>
  );
}
