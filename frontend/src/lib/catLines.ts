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

/** What the cats say at the end of each study guide section. */
const CHEERS = [
  "You've got this.",
  "One section closer to the exam.",
  "Look at you, studying. Proud of you.",
  "Say one thing from this part out loud. Did it stick?",
  "Purr. You're doing great.",
  "Sip of water, stretch, keep going.",
  "This is the hard part. You're doing it.",
  "If this part felt fuzzy, play it again. I'll wait.",
  "Little steps. They add up.",
  "I believe in you. Also, snacks later?",
  "Your brain is getting bigger. Scientifically. Probably.",
  "Quiz yourself after this one. I'll cheer.",
];

/** Said by a section's cat right after that section was read aloud. */
const DONE = ["That's the whole section!", "Section done. Nice listening!", "Finished! Want to hear it again?"];

export function cheerLine(turn: number): string {
  return CHEERS[((turn % CHEERS.length) + CHEERS.length) % CHEERS.length];
}

export function doneLine(turn: number): string {
  return DONE[turn % DONE.length];
}
