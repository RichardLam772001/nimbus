import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api";
import { CatPanel } from "../components/CatPanel";
import { ChatGptSteps } from "../components/ChatGptSteps";
import type { ChatGptPrompt, SourceKind } from "../types";

type Maker = "chatgpt" | "app";

const ACCEPT = ".pdf,.pptx,.docx,.txt,.md,.vtt,.srt,.mp3,.m4a,.wav,.webm,.mp4,.ogg,.flac";

const KIND_LABEL: Record<SourceKind, string> = {
  notes: "Notes",
  slides: "Slides",
  transcript: "Lecture transcript",
  reading: "Reading",
};

/** Mirrors the backend's guess so the list shows what each file will be treated as. */
export function guessKind(name: string): SourceKind {
  const lower = name.toLowerCase();
  if (/\.(vtt|srt|mp3|m4a|wav|webm|mp4|mpeg|mpga|ogg|flac)$/.test(lower) || /transcript|recording/.test(lower))
    return "transcript";
  if (lower.endsWith(".pptx") || /slide|deck/.test(lower)) return "slides";
  if (/reading|chapter/.test(lower)) return "reading";
  return "notes";
}

function sizeLabel(bytes: number) {
  return bytes > 1e6 ? `${(bytes / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1e3))} KB`;
}

export function NewDeck() {
  const navigate = useNavigate();
  const fileInput = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [pasted, setPasted] = useState("");
  const [pastedKind, setPastedKind] = useState<SourceKind>("notes");
  const [includeMc, setIncludeMc] = useState(true);
  const [includeFill, setIncludeFill] = useState(true);
  const [count, setCount] = useState(20);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Without an API key on the server, study sets are made by pasting a prompt into ChatGPT.
  const [hasKey, setHasKey] = useState<boolean | null>(null);
  const [maker, setMaker] = useState<Maker>("chatgpt");
  const [chatgpt, setChatgpt] = useState<ChatGptPrompt | null>(null);

  useEffect(() => {
    api
      .health()
      .then((h) => {
        setHasKey(h.llm_configured);
        setMaker(h.llm_configured ? "app" : "chatgpt");
      })
      .catch(() => setHasKey(false));
  }, []);

  function addFiles(list: FileList | null) {
    if (!list) return;
    const incoming = Array.from(list);
    setFiles((prev) => [...prev, ...incoming.filter((f) => !prev.some((p) => p.name === f.name && p.size === f.size))]);
    if (!title && incoming[0]) setTitle(incoming[0].name.replace(/\.[^.]+$/, ""));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!title.trim()) return setError("Give the study set a name.");
    if (!files.length && !pasted.trim()) return setError("Add a file or paste some text first.");
    if (!includeMc && !includeFill) return setError("Turn on at least one question type.");

    const form = new FormData();
    form.set("title", title.trim());
    files.forEach((f) => form.append("files", f));
    form.set("pasted_text", pasted);
    form.set("pasted_kind", pastedKind);
    form.set("include_mc", String(includeMc));
    form.set("include_fill", String(includeFill));
    form.set("count", String(count));

    setBusy(true);
    try {
      if (maker === "chatgpt") {
        setChatgpt(await api.deckPrompt(form));
        setBusy(false);
        return;
      }
      const deck = await api.createDeck(form);
      navigate(`/decks/${deck.id}`, { state: { justMade: true } });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  }

  async function importReply(reply: string) {
    if (!chatgpt) return;
    setError("");
    setBusy(true);
    try {
      const deck = await api.importDeck({
        title: title.trim(),
        include_mc: includeMc,
        include_fill: includeFill,
        sources: chatgpt.sources,
        reply,
      });
      navigate(`/decks/${deck.id}`, { state: { justMade: true } });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  }

  if (chatgpt) {
    return (
      <main className="page narrow">
        <h1>Make “{title.trim()}” with ChatGPT</h1>
        <ChatGptSteps
          prompt={chatgpt}
          contents={`It has everything ChatGPT needs: what to keep and leave out, how to write the questions, the exact reply format, and your ${chatgpt.sources.length} ${chatgpt.sources.length === 1 ? "source" : "sources"}.`}
          replyHint="Paste the whole answer, including the ```json block. If ChatGPT stops partway, ask it to continue and paste all of it."
          submitLabel="Make study set"
          busyLabel="Making study set…"
          busy={busy}
          error={error}
          onSubmit={importReply}
        />
        <button
          type="button"
          className="link-button"
          onClick={() => {
            setChatgpt(null);
            setError("");
          }}
        >
          Change the material
        </button>
      </main>
    );
  }

  if (busy && maker === "app") {
    return (
      <main className="page working">
        <CatPanel mood="reading" size="small" />
        <div className="working__text" role="status">
          <h1>Reading {files.length + (pasted.trim() ? 1 : 0)} sources</h1>
          <p>
            Sorting out what the exam covers from tangents and logistics, then writing {count} questions. This
            usually takes one to three minutes.
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="page narrow">
      <h1>New study set</h1>
      <form className="sheet new-deck" onSubmit={submit} noValidate>
        <label htmlFor="title">Name</label>
        <input
          id="title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Biology 110 midterm"
          maxLength={200}
        />

        <fieldset>
          <legend>Material</legend>
          <div
            className={`dropzone${dragging ? " dropzone--over" : ""}`}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              addFiles(e.dataTransfer.files);
            }}
          >
            <p>Drop slides, notes, readings, caption files or lecture recordings here.</p>
            <button type="button" className="button" onClick={() => fileInput.current?.click()}>
              Choose files
            </button>
            <input
              ref={fileInput}
              type="file"
              multiple
              accept={ACCEPT}
              hidden
              data-testid="file-input"
              onChange={(e) => {
                addFiles(e.target.files);
                e.target.value = "";
              }}
            />
            <p className="hint">PDF, PowerPoint, Word, text, VTT or SRT captions, and audio.</p>
          </div>

          {files.length > 0 && (
            <ul className="file-list">
              {files.map((f) => (
                <li key={f.name + f.size}>
                  <span className="file-list__name">{f.name}</span>
                  <span className="file-list__kind">
                    {KIND_LABEL[guessKind(f.name)]}, {sizeLabel(f.size)}
                  </span>
                  <button
                    type="button"
                    className="link-button"
                    onClick={() => setFiles(files.filter((x) => x !== f))}
                    aria-label={`Remove ${f.name}`}
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}

          <label htmlFor="pasted">Or paste text</label>
          <textarea
            id="pasted"
            rows={6}
            value={pasted}
            onChange={(e) => setPasted(e.target.value)}
            placeholder="Paste notes or a lecture transcript"
          />
          <label htmlFor="pasted-kind" className="inline-label">
            The pasted text is
          </label>
          <select id="pasted-kind" value={pastedKind} onChange={(e) => setPastedKind(e.target.value as SourceKind)}>
            {Object.entries(KIND_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {label.toLowerCase()}
              </option>
            ))}
          </select>
        </fieldset>

        <fieldset>
          <legend>Questions</legend>
          <label className="switch">
            <input type="checkbox" checked={includeMc} onChange={(e) => setIncludeMc(e.target.checked)} />
            <span className="switch__track" aria-hidden="true" />
            Multiple choice
          </label>
          <label className="switch">
            <input type="checkbox" checked={includeFill} onChange={(e) => setIncludeFill(e.target.checked)} />
            <span className="switch__track" aria-hidden="true" />
            Fill in the blank
          </label>
          <label htmlFor="count">
            How many: <strong>{count}</strong>
          </label>
          <input
            id="count"
            type="range"
            min={5}
            max={60}
            step={5}
            value={count}
            onChange={(e) => setCount(Number(e.target.value))}
          />
        </fieldset>

        <fieldset>
          <legend>Make the questions</legend>
          <div className="makers" role="radiogroup">
            <label className={`maker${maker === "chatgpt" ? " is-on" : ""}`}>
              <input
                type="radio"
                name="maker"
                value="chatgpt"
                checked={maker === "chatgpt"}
                onChange={() => setMaker("chatgpt")}
              />
              <span className="maker__name">With ChatGPT</span>
              <span className="maker__desc">Copy a prompt into ChatGPT and paste its reply back. No API key needed.</span>
            </label>
            <label className={`maker${maker === "app" ? " is-on" : ""}${hasKey === false ? " is-off" : ""}`}>
              <input
                type="radio"
                name="maker"
                value="app"
                checked={maker === "app"}
                disabled={hasKey === false}
                onChange={() => setMaker("app")}
              />
              <span className="maker__name">In the app</span>
              <span className="maker__desc">
                {hasKey === false
                  ? "Needs an API key on the server (LLM_API_KEY)."
                  : "Uses the app's AI key. Takes a minute or two."}
              </span>
            </label>
          </div>
        </fieldset>

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button className="button primary" type="submit" disabled={busy}>
          {maker === "chatgpt" ? (busy ? "Building the prompt…" : "Get ChatGPT prompt") : "Make study set"}
        </button>
      </form>
    </main>
  );
}
