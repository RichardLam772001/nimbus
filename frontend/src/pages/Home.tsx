import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { CatPanel } from "../components/CatPanel";
import { CatPicker } from "../components/CatPicker";
import type { DeckSummary } from "../types";

const dateFormat = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });

export function Home() {
  const [decks, setDecks] = useState<DeckSummary[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api.decks().then(setDecks).catch((e) => setError(e.message));
  }, []);

  return (
    <main className="page home">
      <div className="home__top">
      <CatPanel />

      <section className="decks" aria-labelledby="decks-title">
        <div className="decks__head">
          <h1 id="decks-title">Study sets</h1>
          <Link className="button primary" to="/new">
            New study set
          </Link>
        </div>

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}

        {decks && decks.length === 0 && (
          <div className="empty sheet">
            <h2>Make your first study set</h2>
            <p>
              Upload lecture slides, notes, readings or recordings. Nimbus keeps what the exam covers, sets
              aside what it doesn't, and turns the rest into practice questions.
            </p>
            <Link className="button primary" to="/new">
              Upload material
            </Link>
          </div>
        )}

        {decks && decks.length > 0 && (
          <ul className="deck-list">
            {decks.map((d) => (
              <li key={d.id}>
                <Link to={`/decks/${d.id}`} className="deck-row">
                  <span className="deck-row__title">{d.title}</span>
                  <span className="deck-row__meta">
                    {d.question_count} questions, {d.left_out_count} things left out
                  </span>
                  <time dateTime={d.created_at}>{dateFormat.format(new Date(d.created_at))}</time>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      </div>
      <CatPicker />
    </main>
  );
}
