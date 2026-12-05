import { useEffect, useState } from "react";
import { Link, Route, Routes } from "react-router-dom";
import { accessCode, api, isLocal } from "./api";
import { reset as resetLocalData } from "./local/store";
import { AccessGate } from "./components/AccessGate";
import { CatProvider, useCats } from "./lib/catContext";
import { KIBBLE } from "./cats/sprites";
import { Home } from "./pages/Home";
import { NewDeck } from "./pages/NewDeck";
import { DeckPage } from "./pages/DeckPage";
import { Study } from "./pages/Study";

function Header() {
  const { progress } = useCats();
  return (
    <header className="topbar">
      <Link to="/" className="wordmark">
        Nimbus
      </Link>
      {progress && (
        <span className="kibble-count" title="Right answers so far unlock new cats">
          <span className="kibble-count__bead" style={{ background: KIBBLE }} aria-hidden="true" />
          {progress.kibble_total} kibble
        </span>
      )}
    </header>
  );
}

export function App() {
  const [locked, setLocked] = useState<boolean | null>(null);

  useEffect(() => {
    api
      .health()
      .then(async (h) => {
        if (!h.access_code_required) return setLocked(false);
        if (!accessCode.get()) return setLocked(true);
        try {
          await api.decks();
          setLocked(false);
        } catch {
          setLocked(true);
        }
      })
      .catch(() => setLocked(false)); // pages show their own "can't reach the server" error
  }, []);

  if (locked === null) return null;
  if (locked) return <AccessGate onUnlock={() => setLocked(false)} />;

  return (
    <CatProvider>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <Header />
      <div id="main">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/new" element={<NewDeck />} />
          <Route path="/decks/:id" element={<DeckPage />} />
          <Route path="/decks/:id/study" element={<Study />} />
          <Route
            path="*"
            element={
              <main className="page narrow">
                <h1>Page not found</h1>
                <Link to="/">Go to your study sets</Link>
              </main>
            }
          />
        </Routes>
      </div>
      {isLocal && (
        <footer className="local-note">
          <p>
            This version runs entirely in your browser. Your study sets and cats are saved here, on this device, and
            questions are made by pasting a prompt into ChatGPT.
          </p>
          <button
            type="button"
            className="link-button"
            onClick={() => {
              if (confirm("Reset to the starting study sets and cats? Everything you've added here will be deleted.")) {
                resetLocalData();
                window.location.reload();
              }
            }}
          >
            Reset to starting data
          </button>
        </footer>
      )}
    </CatProvider>
  );
}
