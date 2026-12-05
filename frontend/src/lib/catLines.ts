import type { Mood } from "../types";

/** What a cat "says" in her speech bubble, picked by mood and rotated by a counter. */
const LINES: Record<Mood, string[]> = {
  content: ["I'm ready when you are.", "Got any notes for me?", "Let's study something."],
  happy: ["Crunch. That one was right!", "Mm, kibble. Keep going.", "You knew that one."],
  sad: ["Missed it. That's okay.", "Not that one. It'll come back around.", "We'll get it next time."],
  hungry: ["My bowl is empty. A few right answers would fix that.", "I'm hungry. Quiz time?"],
  full: ["I'm stuffed. Maybe feed someone hungrier?", "So full. You've been studying well."],
  reading: ["Reading your notes. Skipping the bits that won't be on the exam."],
  locked: ["…"],
};

export function catLine(mood: Mood, turn = 0): string {
  const options = LINES[mood];
  return options[turn % options.length];
}

export function moodLabel(mood: Mood): string {
  return {
    content: "content",
    happy: "happy",
    sad: "a little sad",
    hungry: "hungry",
    full: "full",
    reading: "reading your notes",
    locked: "not unlocked yet",
  }[mood];
}
