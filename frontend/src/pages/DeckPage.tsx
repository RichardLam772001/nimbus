import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../api";
import { MoreQuestions } from "../components/MoreQuestions";
import { StudyGuide } from "../components/StudyGuide";
import type { Deck, Point } from "../types";

type Filter = "all" | "kept" | "left";

const CATEGORY: Record<Point["category"], string> = {
  "": "",
  not_on_exam: "Not on the exam",
  tangent: "Tangent",
  logistics: "Logistics",
  duplicate: "Repeat",
  filler: "Filler",
};

export function groupBySource(points: Point[]): [string, Point[]][] {
  const groups = new Map<string, Point[]>();
  for (const p of points) {
    const key = p.source || "Other";
    groups.set(key, [...(groups.get(key) ?? []), p]);
  }
  return [...groups.entries()];
}

export function MarkedUp({ points }: { points: Point[] }) {
  return (
    <>
      {groupBySource(points).map(([source, items]) => (
        <section className="markup" key={source}>
          <h3 className="markup__source">{source}</h3>
          <ol className="markup__list">
            {items.map((p) =>
              p.kept ? (
                <li key={p.id} className="markup__item">
                  {p.topic && <span className="markup__margin">{p.topic}</span>}
                  <p className="markup__text">
                    <mark>{p.point}</mark>
                  </p>
                  {p.excerpt && <p className="markup__quote">“{p.excerpt}”</p>}
                </li>
              ) : (
                <li key={p.id} className="markup__item markup__item--cut">
                  <span className="markup__margin markup__margin--red">{CATEGORY[p.category]}</span>
                  <p className="markup__text">
                    <del>{p.excerpt}</del>
                  </p>
                  {p.reason && <p className="markup__why">{p.reason}</p>}
                </li>
              ),
            )}
          </ol>
        </section>
      ))}
    </>
  );
}

export function DeckPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [deck, setDeck] = useState<Deck | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<"review" | "questions" | "guide">("review");
  const [filter, setFilter] = useState<Filter>("all");
  const [moreOpen, setMoreOpen] = useState(false);
  const [added, setAdded] = useState(0);

  useEffect(() => {
    api.deck(Number(id)).then(setDeck).catch((e) => setError(e.message));
  }, [id]);

  const visible = useMemo(
    () => (deck?.points ?? []).filter((p) => filter === "all" || (filter === "kept" ? p.kept : !p.kept)),
    [deck, filter],
  );

  if (error)
    return (
      <main className="page narrow">
        <p className="error" role="alert">
          {error}
        </p>
        <Link to="/">Back to study sets</Link>
      </main>
    );
  if (!deck) return <main className="page narrow" aria-busy="true" />;

  async function remove() {
    if (!deck || !confirm(`Delete “${deck.title}”? Its questions and progress will be gone.`)) return;
    await api.deleteDeck(deck.id);
    navigate("/");
  }

  return (
    <main className="page deck-page">
      <div className="deck-head">
        <div>
          <h1>{deck.title}</h1>
          <p className="lede">
            {deck.question_count} questions from {deck.kept_count} points worth knowing. {deck.left_out_count}{" "}
            {deck.left_out_count === 1 ? "thing" : "things"} left out.
          </p>
        </div>
        <div className="deck-head__actions">
          <Link className="button primary big" to={`/decks/${deck.id}/study`}>
            Study and feed her
          </Link>
          <button type="button" className="link-button danger" onClick={remove}>
            Delete study set
          </button>
        </div>
      </div>

      <div className="tabs" role="tablist" aria-label="Study set views">
        <button role="tab" aria-selected={tab === "review"} onClick={() => setTab("review")}>
          What was kept and left out
        </button>
        <button role="tab" aria-selected={tab === "questions"} onClick={() => setTab("questions")}>
          Questions
        </button>
        <button role="tab" aria-selected={tab === "guide"} onClick={() => setTab("guide")}>
          Study guide
        </button>
      </div>

      {tab === "guide" ? (
        <div role="tabpanel">
          <StudyGuide deck={deck} onSaved={setDeck} />
        </div>
      ) : tab === "review" ? (
        <div className="sheet ruled" role="tabpanel">
          <div className="filter" role="radiogroup" aria-label="Show">
            {(
              [
                ["all", `Everything (${deck.points.length})`],
                ["kept", `Kept (${deck.kept_count})`],
                ["left", `Left out (${deck.left_out_count})`],
              ] as [Filter, string][]
            ).map(([value, label]) => (
              <button key={value} role="radio" aria-checked={filter === value} onClick={() => setFilter(value)}>
                {label}
              </button>
            ))}
          </div>
          <p className="legend">
            <mark>Highlighted</mark> is what you need for the exam, rewritten as a study point.{" "}
            <del>Struck through</del> was left out, with the reason in red.
          </p>
          <MarkedUp points={visible} />
        </div>
      ) : (
        <div className="sheet" role="tabpanel">
          <div className="question-list__head">
            <p className="question-list__count">
              {deck.question_count} {deck.question_count === 1 ? "question" : "questions"}
            </p>
            <button
              type="button"
              className="button"
              disabled={deck.kept_count === 0}
              onClick={() => {
                setAdded(0);
                setMoreOpen(true);
              }}
            >
              More questions
            </button>
          </div>
          {added > 0 && (
            <p className="notice" role="status">
              Added {added} new {added === 1 ? "question" : "questions"} at the end of the list.
            </p>
          )}
          <ol className="question-list">
            {deck.questions.map((q) => (
              <li key={q.id}>
                <p className="question-list__prompt">{q.prompt}</p>
                {q.kind === "mc" ? (
                  <ul className="question-list__choices">
                    {q.choices.map((c) => (
                      <li key={c} className={c === q.answer ? "is-answer" : undefined}>
                        {c}
                        {c === q.answer && <span className="visually-hidden"> (correct answer)</span>}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="question-list__answer">Answer: {q.answer}</p>
                )}
                {q.times_seen > 0 && (
                  <p className="question-list__record">
                    Right {q.times_correct} of {q.times_seen} times
                  </p>
                )}
              </li>
            ))}
          </ol>
        </div>
      )}

      {moreOpen && (
        <MoreQuestions
          deck={deck}
          onClose={() => setMoreOpen(false)}
          onAdded={(next, n) => {
            setDeck(next);
            setAdded(n);
            setMoreOpen(false);
          }}
        />
      )}
    </main>
  );
}
