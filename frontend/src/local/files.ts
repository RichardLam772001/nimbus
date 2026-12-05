/** Read uploads in the browser. Text and caption files only: PDFs, slides, Word and audio need the full app. */
import type { SourceKind } from "../types";

const TEXT = /\.(txt|md|markdown|csv|rtf|tex|html?)$/i;
const CAPTIONS = /\.(vtt|srt)$/i;

const TIMESTAMP = /^\s*(\d{1,2}:)?\d{1,2}:\d{2}[.,]\d{1,3}\s*-->\s*(\d{1,2}:)?\d{1,2}:\d{2}[.,]\d{1,3}.*$/;

/** Same as parsing.clean_captions on the server. */
export function cleanCaptions(raw: string): string {
  const lines: string[] = [];
  for (const rawLine of raw.split(/\r?\n/)) {
    let line = rawLine.trim();
    if (!line || line === "WEBVTT" || /^(NOTE|STYLE|Kind:|Language:)/.test(line)) continue;
    if (TIMESTAMP.test(line) || /^\s*\d+\s*$/.test(line)) continue;
    line = line.replace(/<[^>]+>/g, "").trim();
    if (line && lines[lines.length - 1] !== line) lines.push(line);
  }
  return lines.join(" ");
}

export function guessKind(name: string): SourceKind {
  const lower = name.toLowerCase();
  if (CAPTIONS.test(lower) || /transcript|recording/.test(lower)) return "transcript";
  if (/slide|deck/.test(lower)) return "slides";
  if (/reading|chapter/.test(lower)) return "reading";
  return "notes";
}

/** file.text(), with a FileReader fallback for older browsers. */
function textOf(file: File): Promise<string> {
  if (typeof file.text === "function") return file.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file);
  });
}

export async function readFile(file: File): Promise<string> {
  if (CAPTIONS.test(file.name)) return cleanCaptions(await textOf(file));
  if (TEXT.test(file.name)) return (await textOf(file)).trim();
  throw new Error(
    `${file.name}: this browser version reads text and caption files (TXT, MD, VTT, SRT). ` +
      "For PDFs, slides, Word files or audio, copy the text in and paste it instead.",
  );
}
