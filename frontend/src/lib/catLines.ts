import type { Interaction, Mood } from "../types";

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

/** The things you can do for a cat who's too full to eat, in the order they're offered. */
export const INTERACTIONS: { kind: Interaction; label: string }[] = [
  { kind: "head_pat", label: "Head pat" },
  { kind: "chin_scratch", label: "Chin scratch" },
  { kind: "ear_scratch", label: "Ear scratch" },
  { kind: "belly_rub", label: "Belly rub" },
  { kind: "brush", label: "Brush" },
];

const REACTIONS: Record<Interaction, string[]> = {
  head_pat: ["Mrrp! Head pats are the best.", "She pushes her head into your hand for more.", "Bonk. She head-butts you back."],
  chin_scratch: ["Purrrrr… right there.", "Her eyes go all squinty.", "She tilts her chin up. More, please."],
  ear_scratch: ["Scratch scratch. She melts.", "One ear flops. Total bliss.", "She leans her whole weight into it."],
  belly_rub: ["It's a trap! …Okay, she allows it.", "She grabs your hand with all four paws, then purrs.", "Belly rubs, just this once. Don't tell anyone."],
  brush: ["Sleek and shiny now.", "So fluffy she could float away.", "She rolls over for the other side."],
};

export function reactionLine(kind: Interaction, turn = 0): string {
  const options = REACTIONS[kind];
  return options[turn % options.length];
}

/** What she says while you have pets to give her. */
export function wantsPetLine(turn = 0): string {
  const options = ["Too full for kibble. A pet, though? Yes please.", "I couldn't eat another bite. Scratches?", "Stuffed. Belly rubs are allowed. Maybe."];
  return options[turn % options.length];
}
