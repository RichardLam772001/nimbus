/**
 * A study round. Each question is asked once; a missed question comes back
 * once more at the end of the round.
 */
export interface Round {
  queue: number[];
  position: number;
  requeued: number[];
  firstTry: Record<number, boolean>;
}

export function shuffle<T>(items: T[], random: () => number = Math.random): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function startRound(ids: number[], random?: () => number): Round {
  return { queue: shuffle(ids, random), position: 0, requeued: [], firstTry: {} };
}

export function current(round: Round): number | undefined {
  return round.queue[round.position];
}

export function record(round: Round, id: number, correct: boolean): Round {
  const firstTry = id in round.firstTry ? round.firstTry : { ...round.firstTry, [id]: correct };
  if (correct || round.requeued.includes(id)) return { ...round, firstTry };
  return {
    ...round,
    firstTry,
    queue: [...round.queue, id],
    requeued: [...round.requeued, id],
  };
}

export function advance(round: Round): Round {
  return { ...round, position: round.position + 1 };
}

export function isDone(round: Round): boolean {
  return round.position >= round.queue.length;
}

export function summary(round: Round) {
  const results = Object.values(round.firstTry);
  const right = results.filter(Boolean).length;
  const missed = Object.entries(round.firstTry)
    .filter(([, ok]) => !ok)
    .map(([id]) => Number(id));
  return { asked: results.length, right, missed };
}
