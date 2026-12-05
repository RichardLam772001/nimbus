import { useState } from "react";
import { accessCode, api, ApiError } from "../api";

/** Shown when the server has ACCESS_CODE set and we don't have the right one. */
export function AccessGate({ onUnlock }: { onUnlock: () => void }) {
  const [code, setCode] = useState("");
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    accessCode.set(code.trim());
    try {
      await api.decks();
      onUnlock();
    } catch (err) {
      setError(err instanceof ApiError && err.status === 401 ? "That code didn't work. Try again." : String(err));
    }
  }

  return (
    <main className="page narrow">
      <form className="sheet gate" onSubmit={submit}>
        <h1>Enter the access code</h1>
        <p>This study app is private. The code is the ACCESS_CODE value set on the server.</p>
        <label htmlFor="code">Access code</label>
        <input id="code" type="password" value={code} onChange={(e) => setCode(e.target.value)} autoFocus />
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button className="button primary" type="submit">
          Unlock
        </button>
      </form>
    </main>
  );
}
