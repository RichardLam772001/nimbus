export type ToWorker =
  | { type: "load"; device: "webgpu" | "wasm"; dtype: "q8" | "fp32" }
  | { type: "generate"; id: number; text: string; voice: string; speed: number }
  | { type: "clear" };

export type FromWorker =
  | { type: "progress"; loaded: number; total: number }
  | { type: "ready" }
  | { type: "load-error"; message: string }
  | { type: "audio"; id: number; samples: Float32Array; rate: number; ms: number }
  | { type: "error"; id: number; message: string }
  | { type: "dropped"; id: number };
