/**
 * Split text into short pieces to speak one at a time. Short pieces work around
 * Chrome cutting off long utterances after about 15 seconds, and let the natural
 * voice start playing before a whole paragraph has been generated.
 */
export function splitSentences(text: string, max = 220): string[] {
  const out: string[] = [];
  for (const s of text.split(/(?<=[.!?…]["'”’)]*)\s+(?=\S)/)) {
    const sentence = s.trim();
    if (!sentence) continue;
    if (sentence.length <= max) {
      out.push(sentence);
      continue;
    }
    // Too long: break at commas, semicolons and dashes, then between words.
    let piece = "";
    for (const clause of sentence.split(/(?<=[,;:—–])\s+/)) {
      for (const word of clause.split(/\s+/)) {
        if (piece && piece.length + word.length + 1 > max) {
          out.push(piece);
          piece = word;
        } else piece = piece ? `${piece} ${word}` : word;
      }
      if (piece.length > max * 0.6) {
        out.push(piece);
        piece = "";
      }
    }
    if (piece) out.push(piece);
  }
  return out;
}

/**
 * Pieces for the natural voice: each call to the model has a fixed cost, so short
 * sentences ("Brain." "Spinal cord.") are joined up to `max` characters. The first
 * sentence stays on its own, so the first audio of a part is ready quickly.
 */
export function speechChunks(text: string, max = 160): string[] {
  const [first, ...rest] = splitSentences(text);
  if (first === undefined) return [];
  const out = [first];
  let chunk = "";
  for (const sentence of rest) {
    if (chunk && chunk.length + sentence.length + 1 > max) {
      out.push(chunk);
      chunk = sentence;
    } else chunk = chunk ? `${chunk} ${sentence}` : sentence;
  }
  if (chunk) out.push(chunk);
  return out;
}
