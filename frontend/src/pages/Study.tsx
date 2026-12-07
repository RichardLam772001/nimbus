import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../api";
import { CatPanel } from "../components/CatPanel";
import { useCats } from "../lib/catContext";
import { CatSwitcher } from "../components/CatPicker";
import { UnlockDialog } from "../components/UnlockDialog";
import { advance, current, isDone, record, shuffle, startRound, summary, type Round } from "../lib/studyQueue";
import type { AnswerResult, Cat, Deck, Mood, Question } from "../types";

interface CardProps {
  question: Question;
  result: AnswerResult | null;
  submitting: boolean;
  onAnswer: (answer: string) => void;
  onNext: () => void;
  /** For tests: the source of randomness for the choice order. */
  random?: () => number;
}

/**
 * Rendered with a fresh key per question, so the picked and typed answers always start empty.
 * The choices are shuffled each time a question is shown, so the answer is never in a spot you can memorize.
 */
export function QuestionCard({ question, result, submitting, onAnswer, onNext, random }: CardProps) {
  const [choices] = useState(() => shuffle(question.choices, random));
  const [picked, setPicked] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const nextButton = useRef<HTMLButtonElement>(null);
  const answered = result !== null;

  useEffect(() => {
    if (answered) nextButton.current?.focus();
  }, [answered]);

  // 1-4 picks a choice; Enter moves on after answering.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.target instanceof HTMLInputElement) return;
      if (!answered && question.kind === "mc" && /^[1-4]$/.test(e.key)) {
        const choice = choices[Number(e.key) - 1];
        if (choice) {
          setPicked(choice);
          onAnswer(choice);
        }
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [answered, question, choices, onAnswer]);

  const [before, after] = question.kind === "fill" ? question.prompt.split("____") : [question.prompt, ""];

  return (
    <article className="sheet question">
      <p className="question__kind">{question.kind === "mc" ? "Multiple choice" : "Fill in the blank"}</p>

      {question.kind === "mc" ? (
        <>
          <h2 id="question-prompt" className="question__prompt">
            {question.prompt}
          </h2>
          <ol className="choices">
            {choices.map((choice, i) => {
              const state = !answered
                ? ""
                : choice === result.answer
                  ? "is-right"
                  : choice === picked
                    ? "is-wrong"
                    : "is-faded";
              return (
                <li key={choice}>
                  <button
                    type="button"
                    className={`choice ${state}`}
                    disabled={answered || submitting}
                    onClick={() => {
                      setPicked(choice);
                      onAnswer(choice);
                    }}
                  >
                    <kbd aria-hidden="true">{i + 1}</kbd>
                    {choice}
                  </button>
                </li>
              );
            })}
          </ol>
        </>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (typed.trim() && !answered) onAnswer(typed);
          }}
        >
          <h2 id="question-prompt" className="question__prompt">
            {before}
            <label htmlFor="blank" className="visually-hidden">
              Your answer
            </label>
            <input
              id="blank"
              className={`blank ${answered ? (result.correct ? "is-right" : "is-wrong") : ""}`}
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              disabled={answered || submitting}
              autoComplete="off"
              autoFocus
              size={Math.max(8, typed.length + 1)}
            />
            {after}
          </h2>
          {!answered && (
            <button className="button primary" type="submit" disabled={!typed.trim() || submitting}>
              Check answer
            </button>
          )}
        </form>
      )}

      {answered && (
        <div className={`feedback ${result.correct ? "feedback--right" : "feedback--wrong"}`} role="status">
          <p className="feedback__head">
            {result.correct
              ? result.pets_earned > 0
                ? `Right. ${result.cat.name} is too full to eat, so you earned her ${result.pets_earned > 1 ? `${result.pets_earned} pets` : "a pet"}. Give it next to her.`
                : result.kibble_earned > 1
                ? `Right. ${result.progress.streak} in a row earns ${result.cat.name} a bonus kibble.`
                : `Right. ${result.cat.name} gets a kibble.`
              : question.kind === "fill"
                ? `Not quite. The answer is “${result.answer}”.`
                : "Not quite. The right answer is highlighted."}
          </p>
          {result.explanation && <p>{result.explanation}</p>}
          <button ref={nextButton} type="button" className="button primary" onClick={onNext}>
            Next question
          </button>
        </div>
      )}
    </article>
  );
}

export function Study() {
  const { id } = useParams();
  const { applyAnswer, feedNext, active } = useCats();
  const [unlocked, setUnlocked] = useState<Cat[]>([]);
  const [deck, setDeck] = useState<Deck | null>(null);
  const [error, setError] = useState("");
  const [kinds, setKinds] = useState<{ mc: boolean; fill: boolean }>({ mc: true, fill: true });
  const [round, setRound] = useState<Round | null>(null);
  const [result, setResult] = useState<AnswerResult | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [mood, setMood] = useState<Mood | undefined>(undefined);
  const [feedKey, setFeedKey] = useState(0);
  const [bowl, setBowl] = useState(0);
  const [turn, setTurn] = useState(0);
  const [earned, setEarned] = useState(0);
  const [petsEarned, setPetsEarned] = useState(0);

  const begin = useCallback((ids: number[]) => {
    setRound(startRound(ids));
    setResult(null);
    setMood(undefined);
    setEarned(0);
    setPetsEarned(0);
    setBowl(0);
  }, []);

  // Start the round once, when the deck arrives. The cancelled flag stops a
  // second (StrictMode) fetch from reshuffling a round that's already showing.
  useEffect(() => {
    let cancelled = false;
    api
      .deck(Number(id))
      .then((d) => {
        if (cancelled) return;
        setDeck(d);
        setKinds({ mc: d.include_mc, fill: d.include_fill });
        begin(d.questions.map((q) => q.id));
      })
      .catch((e) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [id, begin]);

  const pool = useMemo(() => (deck?.questions ?? []).filter((q) => kinds[q.kind]), [deck, kinds]);
  const byId = useMemo(() => new Map((deck?.questions ?? []).map((q) => [q.id, q])), [deck]);

  function changeKinds(next: { mc: boolean; fill: boolean }) {
    if (!deck || !(next.mc || next.fill)) return;
    setKinds(next);
    begin(deck.questions.filter((q) => next[q.kind]).map((q) => q.id));
  }

  const questionId = round ? current(round) : undefined;
  const question = questionId !== undefined ? byId.get(questionId) : undefined;

  const answer = useCallback(
    async (given: string) => {
      if (!round || questionId === undefined || submitting) return;
      setSubmitting(true);
      try {
        const res = await api.answer(questionId, given);
        setResult(res);
        applyAnswer(res);
        if (res.unlocked.length) setUnlocked((u) => [...u, ...res.unlocked]);
        setRound(record(round, questionId, res.correct));
        setMood(res.correct ? "happy" : "sad");
        setTurn((t) => t + 1);
        if (res.correct) {
          if (res.kibble_earned > 0) setFeedKey((k) => k + 1);
          setBowl((b) => b + res.kibble_earned);
          setEarned((e) => e + res.kibble_earned);
          setPetsEarned((p) => p + res.pets_earned);
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        setSubmitting(false);
      }
    },
    [round, questionId, submitting, applyAnswer],
  );

  const next = useCallback(() => {
    setResult(null);
    setMood(undefined);
    setRound((r) => (r ? advance(r) : r));
  }, []);

  if (error && !deck)
    return (
      <main className="page narrow">
        <p className="error" role="alert">
          {error}
        </p>
        <Link to="/">Back to study sets</Link>
      </main>
    );
  if (!deck || !round) return <main className="page narrow" aria-busy="true" />;

  const done = isDone(round);
  const stats = summary(round);
  const total = round.queue.length;
  const both = deck.include_mc && deck.include_fill;

  return (
    <main className="page study">
      <div className="study__main">
        <div className="study__bar">
          <Link to={`/decks/${deck.id}`} className="back">
            {deck.title}
          </Link>
          {both && (
            <div className="kind-toggles" aria-label="Question types">
              {(["mc", "fill"] as const).map((k) => (
                <label key={k} className="chip">
                  <input
                    type="checkbox"
                    checked={kinds[k]}
                    onChange={(e) => changeKinds({ ...kinds, [k]: e.target.checked })}
                  />
                  {k === "mc" ? "Multiple choice" : "Fill in the blank"}
                </label>
              ))}
            </div>
          )}
        </div>

        {!done && question && (
          <>
            <div className="progress" aria-label={`Question ${round.position + 1} of ${total}`}>
              <span style={{ width: `${(round.position / total) * 100}%` }} />
            </div>
            <p className="progress__label">
              Question {round.position + 1} of {total}
              {round.requeued.includes(question.id) && round.position >= total - round.requeued.length
                ? ", a second try"
                : ""}
            </p>
            <QuestionCard key={round.position} question={question} result={result} submitting={submitting} onAnswer={answer} onNext={next} />
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
          </>
        )}

        {done && (
          <section className="sheet finished" aria-live="polite">
            <h2>
              {stats.right} of {stats.asked} right the first time
            </h2>
            <p>
              {petsEarned > 0
                ? `You fed her ${earned} kibble and earned ${petsEarned} ${petsEarned === 1 ? "pet" : "pets"} this round.`
                : `You fed her ${earned} kibble this round.`}
              {stats.missed.length > 0 && " The ones you missed are worth another look."}
            </p>
            <div className="finished__actions">
              {stats.missed.length > 0 && (
                <button type="button" className="button primary" onClick={() => begin(stats.missed)}>
                  Retry the {stats.missed.length} I missed
                </button>
              )}
              <button type="button" className="button" onClick={() => begin(pool.map((q) => q.id))}>
                Study all again
              </button>
              <Link className="button" to={`/decks/${deck.id}`}>
                Back to the study set
              </Link>
            </div>
          </section>
        )}
      </div>

      <aside className="study__cat">
        <CatPanel
          mood={done ? (stats.right >= stats.asked / 2 ? "happy" : "content") : mood}
          bowl={bowl}
          feedKey={feedKey}
          turn={turn}
          size="small"
        />
        {active?.mood === "full" && !mood && <p className="study__hint">She's full, so right answers earn her pets instead. Or pick someone hungrier below.</p>}
        <CatSwitcher />
      </aside>

      {unlocked[0] && (
        <UnlockDialog
          cat={unlocked[0]}
          onFeed={() => {
            void feedNext(unlocked[0].key);
            setUnlocked((u) => u.slice(1));
          }}
          onClose={() => setUnlocked((u) => u.slice(1))}
        />
      )}
    </main>
  );
}
