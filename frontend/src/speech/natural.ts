/**
 * The optional natural voice: Kokoro-82M, an open (Apache 2.0) text-to-speech
 * model that runs entirely in the browser. Nothing is sent anywhere; the model
 * (about 115 MB with its runtime) downloads once, when someone asks for it, and
 * the browser keeps it.
 */
import { aborted, type Engine, type SpeakOptions } from "./engine";
import type { FromWorker, ToWorker } from "./kokoroMessages";
import { speechChunks } from "./sentences";

/** Roughly what the first download costs, for the button label. */
export const DOWNLOAD_MB = 115;
const MODEL_URL = "https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/main/onnx/model_quantized.onnx";
const CACHES = ["transformers-cache", "kokoro-voices"];
/** Pieces of generated audio kept for replays, oldest dropped first. */
const MAX_CACHED = 150;

export type LoadState =
  | { status: "absent" }
  | { status: "downloading"; loaded: number; total: number }
  | { status: "ready" }
  | { status: "error"; message: string };

type Listener = (state: LoadState) => void;

/** Whether this browser can run it at all. */
export const naturalSupported = () =>
  typeof Worker !== "undefined" && typeof WebAssembly !== "undefined" && typeof AudioContext !== "undefined";

/** True if the model is already in the browser's cache from an earlier visit. */
export async function isDownloaded(): Promise<boolean> {
  try {
    // caches.match doesn't create the cache the way caches.open would.
    return Boolean(await caches.match(MODEL_URL, { cacheName: "transformers-cache" }));
  } catch {
    return false;
  }
}

/** Delete the downloaded model and voices to free the space. */
export async function removeDownload() {
  natural.shutdown();
  await Promise.all(CACHES.map((name) => caches.delete(name).catch(() => false)));
}

class NaturalVoice implements Engine {
  private worker: Worker | null = null;
  private state: LoadState = { status: "absent" };
  private listeners = new Set<Listener>();
  private nextId = 1;
  private pending = new Map<number, { resolve: (a: AudioBuffer) => void; reject: (e: Error) => void }>();
  /** Generated audio by voice, speed and text, so replays and resumes are instant. */
  private audio = new Map<string, Promise<AudioBuffer>>();
  private context: AudioContext | null = null;

  get loadState() {
    return this.state;
  }

  subscribe(listener: Listener) {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  }

  private set(state: LoadState) {
    this.state = state;
    for (const listener of this.listeners) listener(state);
  }

  /** Download (or load from cache) and start the model. */
  load() {
    if (this.state.status === "ready" || this.state.status === "downloading") return;
    this.set({ status: "downloading", loaded: 0, total: 0 });
    // CPU (WebAssembly) with the 8-bit model: about 92 MB, and it ran faster than
    // WebGPU with the same model in testing. The full-precision GPU model is 326 MB.
    this.send({ type: "load", device: "wasm", dtype: "q8" });
  }

  /**
   * Call from a click handler: browsers only allow audio to start after the
   * person interacts with the page, and iOS needs the context made right then.
   */
  unlock() {
    this.context ??= new AudioContext();
    if (this.context.state === "suspended") void this.context.resume();
  }

  shutdown() {
    this.worker?.terminate();
    this.worker = null;
    for (const p of this.pending.values()) p.reject(new Error("The natural voice was turned off."));
    this.pending.clear();
    this.audio.clear();
    this.set({ status: "absent" });
  }

  private send(message: ToWorker) {
    if (!this.worker) {
      this.worker = new Worker(new URL("./kokoro.worker.ts", import.meta.url), { type: "module" });
      this.worker.onmessage = (event: MessageEvent<FromWorker>) => this.receive(event.data);
      this.worker.onerror = (event) => this.set({ status: "error", message: event.message || "The natural voice failed to start." });
    }
    this.worker.postMessage(message);
  }

  private receive(message: FromWorker) {
    switch (message.type) {
      case "progress":
        if (this.state.status !== "ready") this.set({ status: "downloading", loaded: message.loaded, total: message.total });
        break;
      case "ready":
        this.set({ status: "ready" });
        break;
      case "load-error":
        this.set({ status: "error", message: message.message });
        for (const p of this.pending.values()) p.reject(new Error(message.message));
        this.pending.clear();
        this.audio.clear();
        break;
      case "audio": {
        const p = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (!p) break;
        this.unlock();
        const buffer = this.context!.createBuffer(1, message.samples.length, message.rate);
        buffer.copyToChannel(message.samples as Float32Array<ArrayBuffer>, 0);
        p.resolve(buffer);
        break;
      }
      case "error":
      case "dropped": {
        const p = this.pending.get(message.id);
        this.pending.delete(message.id);
        p?.reject(message.type === "error" ? new Error(message.message) : aborted());
        break;
      }
    }
  }

  private generate(text: string, { voice, rate }: SpeakOptions): Promise<AudioBuffer> {
    const key = `${voice}|${rate}|${text}`;
    let audio = this.audio.get(key);
    if (!audio) {
      const id = this.nextId++;
      audio = new Promise<AudioBuffer>((resolve, reject) => this.pending.set(id, { resolve, reject }));
      // Failed or dropped jobs are forgotten so they're retried next time.
      audio.catch(() => this.audio.delete(key));
      this.audio.set(key, audio);
      // Keep the most recent audio only: about 100 KB a second adds up over a long guide.
      if (this.audio.size > MAX_CACHED) this.audio.delete(this.audio.keys().next().value!);
      this.send({ type: "generate", id, text, voice, speed: rate });
    }
    return audio;
  }

  /** Queue the next part too, so the model never sits idle between parts. */
  prepare(text: string, options: SpeakOptions) {
    for (const piece of speechChunks(text)) void this.generate(piece, options).catch(() => {});
  }

  async speak(text: string, options: SpeakOptions, signal: AbortSignal) {
    if (signal.aborted) throw aborted();
    this.load();
    this.unlock();
    const pieces = speechChunks(text);
    // Drop queued work from wherever the reader was before (a skip or a restart).
    signal.addEventListener("abort", () => this.send({ type: "clear" }), { once: true });
    // Queue every piece now: the model makes audio a little slower than it plays,
    // so it should always be working on what comes next.
    const audio = pieces.map((piece) => this.generate(piece, options));
    for (const promise of audio) promise.catch(() => {});
    for (const buffer of audio) await this.play(await abortable(buffer, signal), signal);
  }

  private play(buffer: AudioBuffer, signal: AbortSignal) {
    return new Promise<void>((resolve, reject) => {
      if (signal.aborted) return reject(aborted());
      const source = this.context!.createBufferSource();
      source.buffer = buffer;
      source.connect(this.context!.destination);
      const stop = () => {
        source.onended = null;
        source.stop();
        reject(aborted());
      };
      signal.addEventListener("abort", stop, { once: true });
      source.onended = () => {
        signal.removeEventListener("abort", stop);
        resolve();
      };
      source.start();
    });
  }
}

function abortable<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    if (signal.aborted) return reject(aborted());
    const stop = () => reject(aborted());
    signal.addEventListener("abort", stop, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener("abort", stop);
        resolve(value);
      },
      (error) => {
        signal.removeEventListener("abort", stop);
        reject(error);
      },
    );
  });
}

export const natural = new NaturalVoice();
