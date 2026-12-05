/// <reference lib="webworker" />
/**
 * Runs the Kokoro voice model off the main thread, so the page stays smooth
 * while audio is generated. The page runs a few of these side by side and hands
 * each one job at a time; jobs that arrive while one runs wait their turn.
 */
import { env, KokoroTTS } from "kokoro-js";
import type { FromWorker, ToWorker } from "./kokoroMessages";

declare const self: DedicatedWorkerGlobalScope;

// Serve the speech runtime (about 21 MB) from this site, not a CDN, so it's the
// exact version we tested and the browser caches it with everything else.
// The runtime's own loader (mjs) is served too: when the page can use several
// CPU cores, the runtime starts its helper threads from that file.
env.wasmPaths = {
  wasm: new URL("../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.jsep.wasm", import.meta.url).href,
  mjs: new URL("../../node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.jsep.mjs", import.meta.url).href,
};

export const MODEL_ID = "onnx-community/Kokoro-82M-v1.0-ONNX";

let model: Promise<KokoroTTS> | null = null;
const queue: Extract<ToWorker, { type: "generate" }>[] = [];
let busy = false;

const post = (message: FromWorker, transfer: Transferable[] = []) => self.postMessage(message, transfer);

function load(device: "webgpu" | "wasm" = "wasm", dtype: "q8" | "fp32" = "q8"): Promise<KokoroTTS> {
  if (model) return model;
  const files = new Map<string, { loaded: number; total: number }>();
  model = KokoroTTS.from_pretrained(MODEL_ID, {
    dtype,
    device,
    progress_callback: (info) => {
      if (info.status !== "progress") return;
      files.set(info.file, { loaded: info.loaded, total: info.total });
      let loaded = 0;
      let total = 0;
      for (const f of files.values()) {
        loaded += f.loaded;
        total += f.total;
      }
      post({ type: "progress", loaded, total });
    },
  });
  model.then(
    () => post({ type: "ready" }),
    (error) => {
      model = null;
      post({ type: "load-error", message: error instanceof Error ? error.message : String(error) });
    },
  );
  return model;
}

async function pump() {
  if (busy) return;
  busy = true;
  while (queue.length) {
    const job = queue.shift()!;
    try {
      const tts = await load();
      const started = performance.now();
      const audio = await tts.generate(job.text, { voice: job.voice as "af_heart", speed: job.speed });
      const samples = audio.audio as Float32Array;
      const ms = Math.round(performance.now() - started);
      post({ type: "audio", id: job.id, samples, rate: audio.sampling_rate, ms }, [samples.buffer]);
    } catch (error) {
      post({ type: "error", id: job.id, message: error instanceof Error ? error.message : String(error) });
    }
  }
  busy = false;
}

self.onmessage = (event: MessageEvent<ToWorker>) => {
  const message = event.data;
  if (message.type === "load") load(message.device, message.dtype).catch(() => {});
  else if (message.type === "generate") {
    queue.push(message);
    void pump();
  } else if (message.type === "clear") {
    for (const job of queue) post({ type: "dropped", id: job.id });
    queue.length = 0;
  }
};
