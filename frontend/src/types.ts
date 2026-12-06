export type Mood = "content" | "happy" | "sad" | "hungry" | "full" | "reading" | "locked";

export interface Cat {
  key: string;
  name: string;
  description: string;
  unlock_at: number;
  fancy: boolean;
  unlocked: boolean;
  fullness: number | null;
  mood: Mood;
  kibble_eaten: number;
  /** 0-100; null while locked. Pets raise it, and it slowly wears off. */
  happiness: number | null;
  /** Head pats, belly rubs and so on she's had. */
  pets: number;
}

/** What you can do for a cat who's too full to eat. */
export type Interaction = "head_pat" | "chin_scratch" | "belly_rub" | "ear_scratch" | "brush";

export interface PetResult {
  kind: Interaction;
  cat: Cat;
  progress: Progress;
}

export interface MoreQuestionsResult {
  added: number;
  deck: Deck;
}

export interface Progress {
  kibble_total: number;
  streak: number;
  best_streak: number;
  total_correct: number;
  total_wrong: number;
  active_cat: string;
  /** Earned by right answers while the cat being fed is full. */
  pets_banked: number;
}

export interface CatsResponse {
  progress: Progress;
  cats: Cat[];
}

export interface DeckSummary {
  id: number;
  title: string;
  created_at: string;
  include_mc: boolean;
  include_fill: boolean;
  question_count: number;
  kept_count: number;
  left_out_count: number;
}

export type SourceKind = "notes" | "slides" | "transcript" | "reading";

export interface Point {
  id: number;
  kept: boolean;
  point: string;
  excerpt: string;
  source: string;
  topic: string;
  reason: string;
  category: "" | "not_on_exam" | "tangent" | "logistics" | "duplicate" | "filler";
}

export interface Question {
  id: number;
  kind: "mc" | "fill";
  prompt: string;
  choices: string[];
  answer: string;
  explanation: string;
  topic: string;
  times_seen: number;
  times_correct: number;
}

export interface Deck extends DeckSummary {
  /** Markdown study guide; empty until one is made. */
  guide: string;
  sources: { id: number; name: string; kind: SourceKind; chars: number }[];
  points: Point[];
  questions: Question[];
}

export interface AnswerResult {
  correct: boolean;
  answer: string;
  explanation: string;
  kibble_earned: number;
  /** Right answers while she's full earn pets instead of kibble. */
  pets_earned: number;
  cat: Cat;
  progress: Progress;
  unlocked: Cat[];
}

export interface PromptSource {
  name: string;
  kind: SourceKind;
  text: string;
}

export interface ChatGptPrompt {
  prompt: string;
  chars: number;
  sources: PromptSource[];
}

export interface ImportBody {
  title: string;
  include_mc: boolean;
  include_fill: boolean;
  sources: PromptSource[];
  reply: string;
}
