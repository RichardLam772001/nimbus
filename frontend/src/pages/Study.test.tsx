import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { QuestionCard } from "./Study";
import type { AnswerResult, Cat, Progress, Question } from "../types";

const mc: Question = {
  id: 1,
  kind: "mc",
  prompt: "Where is ATP made?",
  choices: ["Nucleus", "Mitochondria", "Ribosome", "Vacuole"],
  answer: "Mitochondria",
  explanation: "Cellular respiration.",
  topic: "Cells",
  times_seen: 0,
  times_correct: 0,
};

const fill: Question = { ...mc, id: 2, kind: "fill", prompt: "Water moves toward higher ____ concentration.", choices: [], answer: "solute" };

const cat: Cat = { key: "nimbus", name: "Nimbus", description: "Silver tabby", unlock_at: 0, fancy: false, unlocked: true, fullness: 50, mood: "happy", kibble_eaten: 1, happiness: 50, pets: 0 };
const progress: Progress = { kibble_total: 1, streak: 1, best_streak: 1, total_correct: 1, total_wrong: 0, active_cat: "nimbus", pets_banked: 0 };

describe("QuestionCard", () => {
  it("sends the clicked choice", async () => {
    const onAnswer = vi.fn();
    render(<QuestionCard question={mc} result={null} submitting={false} onAnswer={onAnswer} onNext={() => {}} />);
    await userEvent.click(screen.getByRole("button", { name: /Mitochondria/ }));
    expect(onAnswer).toHaveBeenCalledWith("Mitochondria");
  });

  it("answers with number keys, by the order shown", async () => {
    const onAnswer = vi.fn();
    render(<QuestionCard question={mc} result={null} submitting={false} onAnswer={onAnswer} onNext={() => {}} />);
    const third = screen.getAllByRole("button")[2].textContent?.replace(/^3/, "");
    await userEvent.keyboard("3");
    expect(onAnswer).toHaveBeenCalledWith(third);
  });

  it("shuffles the choices each time a question is shown", () => {
    const order = (random: () => number) => {
      const { unmount } = render(<QuestionCard question={mc} result={null} submitting={false} onAnswer={() => {}} onNext={() => {}} random={random} />);
      const shown = screen.getAllByRole("button").map((b) => b.textContent?.slice(1));
      unmount();
      return shown;
    };
    const first = order(() => 0);
    const second = order(() => 0.99);
    expect([...first].sort()).toEqual([...mc.choices].sort());
    expect(first).not.toEqual(second);
    expect(first).not.toEqual(mc.choices);
  });

  it("puts the blank inline and submits the typed answer", async () => {
    const onAnswer = vi.fn();
    render(<QuestionCard question={fill} result={null} submitting={false} onAnswer={onAnswer} onNext={() => {}} />);
    await userEvent.type(screen.getByLabelText("Your answer"), "solutes");
    await userEvent.click(screen.getByRole("button", { name: "Check answer" }));
    expect(onAnswer).toHaveBeenCalledWith("solutes");
  });

  it("shows the right answer and explanation after a miss", () => {
    const result: AnswerResult = { correct: false, answer: "solute", explanation: "Osmosis.", kibble_earned: 0, pets_earned: 0, cat: { ...cat, mood: "sad" }, progress: { ...progress, streak: 0 }, unlocked: [] };
    render(<QuestionCard question={fill} result={result} submitting={false} onAnswer={() => {}} onNext={() => {}} />);
    expect(screen.getByRole("status").textContent).toContain("The answer is “solute”");
    expect(screen.getByText("Osmosis.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Next question" })).toBeTruthy();
  });

  it("tells you about the bonus kibble on a streak", () => {
    const result: AnswerResult = { correct: true, answer: "Mitochondria", explanation: "", kibble_earned: 2, pets_earned: 0, cat, progress: { ...progress, streak: 5 }, unlocked: [] };
    render(<QuestionCard question={mc} result={result} submitting={false} onAnswer={() => {}} onNext={() => {}} />);
    expect(screen.getByRole("status").textContent).toContain("5 in a row earns Nimbus a bonus kibble");
  });

  it("says she earned a pet when she's too full to eat", () => {
    const result: AnswerResult = { correct: true, answer: "Mitochondria", explanation: "", kibble_earned: 0, pets_earned: 1, cat: { ...cat, fullness: 95 }, progress: { ...progress, pets_banked: 1 }, unlocked: [] };
    render(<QuestionCard question={mc} result={result} submitting={false} onAnswer={() => {}} onNext={() => {}} />);
    expect(screen.getByRole("status").textContent).toContain("Nimbus is too full to eat, so you earned her a pet");
  });
});

