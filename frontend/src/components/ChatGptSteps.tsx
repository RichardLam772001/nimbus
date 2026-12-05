import { useRef, useState } from "react";
import type { ChatGptPrompt } from "../types";

interface Props {
  title: string;
  data: ChatGptPrompt;
  busy: boolean;
  error: string;
  onSubmit: (reply: string) => void;
  onBack: () => void;
}

const LONG_PROMPT = 100_000;

/** Copy a prompt into ChatGPT, then paste its reply back. No API key needed. */
export function ChatGptSteps({ title, data, busy, error, onSubmit, onBack }: Props) {
  const [reply, setReply] = useState("");
  const [copied, setCopied] = useState(false);
  const promptBox = useRef<HTMLTextAreaElement>(null);

  async function copy() {
    try {
      await navigator.clipboard.writeText(data.prompt);
    } catch {
      // Clipboard API blocked (e.g. not https): select the text so Cmd/Ctrl+C works.
      promptBox.current?.select();
      document.execCommand?.("copy");
    }
    setCopied(true);
  }

  return (
    <main className="page narrow">
      <h1>Make “{title}” with ChatGPT</h1>
      <ol className="steps">
        <li className="sheet step">
          <h2>Copy this prompt into ChatGPT</h2>
          <p>
            It has everything ChatGPT needs: what to keep and leave out, how to write the questions, the exact reply
            format, and your {data.sources.length} {data.sources.length === 1 ? "source" : "sources"}.
          </p>
          <label htmlFor="chatgpt-prompt" className="visually-hidden">
            Prompt for ChatGPT
          </label>
          <textarea id="chatgpt-prompt" ref={promptBox} readOnly rows={7} value={data.prompt} className="prompt-box" />
          <div className="step__actions">
            <button type="button" className="button primary" onClick={copy}>
              {copied ? "Copied" : "Copy prompt"}
            </button>
            <a className="button" href="https://chatgpt.com/" target="_blank" rel="noreferrer">
              Open ChatGPT
            </a>
            <span className="step__meta">{data.chars.toLocaleString()} characters</span>
          </div>
          {data.chars > LONG_PROMPT && (
            <p className="hint">
              That's a long prompt. If ChatGPT says it's too long, go back and split the material into smaller study
              sets.
            </p>
          )}
        </li>
        <li className="sheet step">
          <h2>Paste ChatGPT's reply</h2>
          <p>Paste the whole answer, including the ```json block. If ChatGPT stops partway, ask it to continue and paste all of it.</p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onSubmit(reply);
            }}
          >
            <label htmlFor="chatgpt-reply" className="visually-hidden">
              ChatGPT's reply
            </label>
            <textarea
              id="chatgpt-reply"
              rows={9}
              value={reply}
              onChange={(e) => setReply(e.target.value)}
              placeholder="Paste ChatGPT's reply here"
            />
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <button className="button primary big" type="submit" disabled={busy || !reply.trim()}>
              {busy ? "Making study set…" : "Make study set"}
            </button>
          </form>
        </li>
      </ol>
      <button type="button" className="link-button" onClick={onBack}>
        Change the material
      </button>
    </main>
  );
}
