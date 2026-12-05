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

/** How urgently a piece of audio is needed. Lower numbers are made first. */
export const NOW = 0;
export const AHEAD = 1;
export const BACKGROUND = 2;

interface Job {
  id: number;
  key: string;
  text: string;
  voice: string;
  speed: number;
  priority: number;
  resolve: (a: AudioBuffer) => void;
  reject: (e: Error) => void;
}

interface Slot {
  worker: Worker;
  ready: boolean;
  job: Job | null;
}

/**
 * How many copies of the model to run side by side. Each makes one piece of
 * audio at a time, so two or three keep well ahead of playback, even where the
 * browser can't use several cores per copy. Each copy needs about 150 MB of
 * memory, so phones and small machines run one.
 */
function poolSize() {
  const cores = navigator.hardwareConcurrency || 4;
  const phone = typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches;
  if (phone || cores < 6) return 1;
  return cores >= 12 ? 3 : 2;
}

class NaturalVoice implements Engine {
  private slots: Slot[] = [];
  private state: LoadState = { status: "absent" };
  private listeners = new Set<Listener>();
  private nextId = 1;
  /** Jobs waiting for a free copy of the model. */
  private queue: Job[] = [];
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
    // The first copy downloads the model; the others start once it's cached.
    if (!this.slots.length) this.spawn();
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
    for (const slot of this.slots) slot.worker.terminate();
    const stopped = new Error("The natural voice was turned off.");
    for (const slot of this.slots) slot.job?.reject(stopped);
    for (const job of this.queue) job.reject(stopped);
    this.slots = [];
    this.queue = [];
    this.audio.clear();
    this.set({ status: "absent" });
  }

  private spawn() {
    const worker = new Worker(new URL("./kokoro.worker.ts", import.meta.url), { type: "module" });
    const slot: Slot = { worker, ready: false, job: null };
    const primary = this.slots.length === 0;
    worker.onmessage = (event: MessageEvent<FromWorker>) => this.receive(slot, primary, event.data);
    worker.onerror = (event) => {
      if (primary) this.set({ status: "error", message: event.message || "The natural voice failed to start." });
      else this.retire(slot);
    };
    this.slots.push(slot);
    // CPU (WebAssembly) with the 8-bit model: about 92 MB, and it ran faster than
    // WebGPU with the same model in testing. The full-precision GPU model is 326 MB.
    worker.postMessage({ type: "load", device: "wasm", dtype: "q8" } satisfies ToWorker);
  }

  /** An extra copy that failed (often for lack of memory) is dropped; the others carry on. */
  private retire(slot: Slot) {
    slot.worker.terminate();
    this.slots = this.slots.filter((s) => s !== slot);
    if (slot.job) this.queue.unshift(slot.job);
    this.dispatch();
  }

  private receive(slot: Slot, primary: boolean, message: FromWorker) {
    switch (message.type) {
      case "progress":
        if (primary && this.state.status !== "ready") this.set({ status: "downloading", loaded: message.loaded, total: message.total });
        break;
      case "ready":
        slot.ready = true;
        if (primary) {
          this.set({ status: "ready" });
          for (let i = 1; i < poolSize(); i++) this.spawn();
        }
        this.dispatch();
        break;
      case "load-error":
        if (!primary) return this.retire(slot);
        this.set({ status: "error", message: message.message });
        for (const job of this.queue) job.reject(new Error(message.message));
        this.queue = [];
        this.audio.clear();
        for (const s of this.slots) s.worker.terminate();
        this.slots = [];
        break;
      case "audio": {
        const job = slot.job;
        slot.job = null;
        if (job && job.id === message.id) {
          this.unlock();
          const buffer = this.context!.createBuffer(1, message.samples.length, message.rate);
          buffer.copyToChannel(message.samples as Float32Array<ArrayBuffer>, 0);
          if (import.meta.env.DEV) {
            const ratio = message.ms / (buffer.duration * 1000);
            console.warn(
              `[voice] ${message.ms} ms to make ${Math.round(buffer.duration * 1000)} ms of audio (${ratio.toFixed(2)}x) · ` +
                `copy ${this.slots.indexOf(slot) + 1} of ${this.slots.length} · multi-threaded: ${self.crossOriginIsolated} · ` +
                `waiting: ${this.queue.length} · "${job.text.slice(0, 40)}"`,
            );
          }
          job.resolve(buffer);
        }
        this.dispatch();
        break;
      }
      case "error":
      case "dropped": {
        const job = slot.job;
        slot.job = null;
        if (job && job.id === message.id) job.reject(message.type === "error" ? new Error(message.message) : aborted());
        this.dispatch();
        break;
      }
    }
  }

  /** Hand the most urgent waiting jobs to free copies of the model. */
  private dispatch() {
    for (const slot of this.slots) {
      if (!slot.ready || slot.job || !this.queue.length) continue;
      let best = 0;
      for (let i = 1; i < this.queue.length; i++) if (this.queue[i].priority < this.queue[best].priority) best = i;
      const [job] = this.queue.splice(best, 1);
      slot.job = job;
      slot.worker.postMessage({ type: "generate", id: job.id, text: job.text, voice: job.voice, speed: job.speed } satisfies ToWorker);
    }
  }

  private generate(text: string, { voice, rate }: SpeakOptions, priority: number): Promise<AudioBuffer> {
    const key = `${voice}|${rate}|${text}`;
    const waiting = this.queue.find((j) => j.key === key);
    if (waiting) waiting.priority = Math.min(waiting.priority, priority);
    let audio = this.audio.get(key);
    if (!audio) {
      audio = new Promise<AudioBuffer>((resolve, reject) => {
        this.queue.push({ id: this.nextId++, key, text, voice, speed: rate, priority, resolve, reject });
      });
      // Failed or dropped jobs are forgotten so they're retried next time.
      audio.catch(() => this.audio.delete(key));
      this.audio.set(key, audio);
      // Keep the most recent audio only: about 100 KB a second adds up over a long guide.
      if (this.audio.size > MAX_CACHED) this.audio.delete(this.audio.keys().next().value!);
      this.dispatch();
    }
    return audio;
  }

  /** Get a part ready before it's reached, so the voice never waits between parts. */
  prepare(text: string, options: SpeakOptions) {
    for (const piece of speechChunks(text)) void this.generate(piece, options, AHEAD).catch(() => {});
  }

  /**
   * Quietly make the opening of each part while nothing is playing, so pressing
   * Play anywhere starts at once. Anything actually being played goes first.
   */
  warm(texts: string[], options: SpeakOptions) {
    if (this.state.status !== "ready") return;
    for (const text of texts) {
      for (const piece of speechChunks(text).slice(0, 2)) void this.generate(piece, options, BACKGROUND).catch(() => {});
    }
  }

  /** Drop waiting work that was only needed for where the reader was before. */
  private clear() {
    const keep: Job[] = [];
    for (const job of this.queue) {
      if (job.priority === BACKGROUND) keep.push(job);
      else job.reject(aborted());
    }
    this.queue = keep;
  }

  async speak(text: string, options: SpeakOptions, signal: AbortSignal) {
    if (signal.aborted) throw aborted();
    this.load();
    this.unlock();
    const pieces = speechChunks(text);
    signal.addEventListener("abort", () => this.clear(), { once: true });
    // Queue every piece now: the model should always be working on what comes next.
    const audio = pieces.map((piece) => this.generate(piece, options, NOW));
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
