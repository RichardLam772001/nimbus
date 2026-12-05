import { useRef, useState, type ReactNode } from "react";

interface Props {
  /** What the prompt contains, in one sentence. */
  contents: ReactNode;
  prompt: { prompt: string; chars: number };
  /** What to tell people about pasting the reply back. */
  replyHint: ReactNode;
  submitLabel: string;
  busyLabel: string;
  busy: boolean;
  error: string;
  onSubmit: (reply: string) => void;
}

const LONG_PROMPT = 100_000;

/** Copy a prompt into ChatGPT, then paste its reply back. No API key needed. */
export function ChatGptSteps({ contents, prompt, replyHint, submitLabel, busyLabel, busy, error, onSubmit }: Props) {
  const [reply, setReply] = useState("");
  const [copied, setCopied] = useState(false);
  const promptBox = useRef<HTMLTextAreaElement>(null);

  async function copy() {
    try {
      await navigator.clipboard.writeText(prompt.prompt);
    } catch {
      // Clipboard API blocked (e.g. not https): select the text so Cmd/Ctrl+C works.
      promptBox.current?.select();
      document.execCommand?.("copy");
    }
    setCopied(true);
  }

  return (
    <ol className="steps">
      <li className="sheet step">
        <h2>Copy this prompt into ChatGPT</h2>
        <p>{contents}</p>
        <label htmlFor="chatgpt-prompt" className="visually-hidden">
          Prompt for ChatGPT
        </label>
        <textarea id="chatgpt-prompt" ref={promptBox} readOnly rows={7} value={prompt.prompt} className="prompt-box" />
        <div className="step__actions">
          <button type="button" className="button primary" onClick={copy}>
            {copied ? "Copied" : "Copy prompt"}
          </button>
          <a className="button" href="https://chatgpt.com/" target="_blank" rel="noreferrer">
            Open ChatGPT
          </a>
          <span className="step__meta">{prompt.chars.toLocaleString()} characters</span>
        </div>
        {prompt.chars > LONG_PROMPT && (
          <p className="hint">
            That's a long prompt. If ChatGPT says it's too long, split the material into smaller study sets.
          </p>
        )}
      </li>
      <li className="sheet step">
        <h2>Paste ChatGPT's reply</h2>
        <p>{replyHint}</p>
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
            {busy ? busyLabel : submitLabel}
          </button>
        </form>
      </li>
    </ol>
  );
}
