import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULTS, loadSettings, saveSettings, SETTINGS_KEY } from "./settings";

describe("read-aloud settings", () => {
  beforeEach(() => localStorage.clear());

  it("defaults to the built-in browser voice", () => {
    expect(loadSettings()).toEqual(DEFAULTS);
    expect(DEFAULTS.engine).toBe("browser");
  });

  it("remembers choices", () => {
    saveSettings({ engine: "natural", rate: 1.5, browserVoice: "Samantha", naturalVoice: "bf_emma" });
    expect(loadSettings()).toEqual({ engine: "natural", rate: 1.5, browserVoice: "Samantha", naturalVoice: "bf_emma" });
  });

  it("falls back to defaults for broken or unknown values", () => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ engine: "robot", rate: 9, naturalVoice: "nope", browserVoice: 3 }));
    expect(loadSettings()).toEqual(DEFAULTS);
    localStorage.setItem(SETTINGS_KEY, "{not json");
    expect(loadSettings()).toEqual(DEFAULTS);
  });

  it("is kept apart from study progress", () => {
    saveSettings(DEFAULTS);
    expect(Object.keys(localStorage)).toEqual([SETTINGS_KEY]);
    expect(SETTINGS_KEY.startsWith("nimbus.local")).toBe(false);
  });
});
