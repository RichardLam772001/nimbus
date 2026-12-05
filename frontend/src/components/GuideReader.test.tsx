import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const naturalMock = vi.hoisted(() => {
  let listener: ((s: unknown) => void) | null = null;
  return {
    state: { status: "absent" } as { status: string },
    load: vi.fn(),
    unlock: vi.fn(),
    emit(state: { status: string }) {
      this.state = state;
      listener?.(state);
    },
    subscribe(l: (s: unknown) => void) {
      listener = l;
      return () => (listener = null);
    },
  };
});

vi.mock("../speech/natural", () => ({
  DOWNLOAD_MB: 115,
  naturalSupported: () => true,
  isDownloaded: async () => false,
  removeDownload: vi.fn(),
  natural: {
    get loadState() {
      return naturalMock.state;
    },
    subscribe: (l: (s: unknown) => void) => naturalMock.subscribe(l),
    load: naturalMock.load,
    unlock: naturalMock.unlock,
    speak: vi.fn(() => new Promise(() => {})),
    warm: vi.fn(),
  },
}));

import { GuideReader } from "./GuideReader";

const GUIDE = "# Nerves\n\nThey carry signals.\n\n- **Neurons** fire\n- Glia help";

/** A stand-in for the browser's speech API that records what it was asked to say. */
function installSpeech() {
  const said: SpeechSynthesisUtterance[] = [];
  class Utterance {
    text: string;
    rate = 1;
    voice: unknown = null;
    lang = "";
    onend: (() => void) | null = null;
    onerror: ((e: { error: string }) => void) | null = null;
    constructor(text: string) {
      this.text = text;
    }
  }
  const synth = {
    speaking: false,
    pending: false,
    speak: vi.fn((u: SpeechSynthesisUtterance) => said.push(u)),
    cancel: vi.fn(() => {
      const u = said.at(-1) as unknown as Utterance | undefined;
      u?.onerror?.({ error: "interrupted" });
    }),
    getVoices: () => [
      { name: "Samantha", lang: "en-US", voiceURI: "samantha", default: true },
      { name: "Thomas", lang: "fr-FR", voiceURI: "thomas", default: false },
    ],
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };
  Object.assign(window, { speechSynthesis: synth, SpeechSynthesisUtterance: Utterance });
  const finish = () => act(() => (said.at(-1) as unknown as Utterance).onend?.());
  return { said, synth, finish };
}

describe("GuideReader", () => {
  beforeEach(() => {
    localStorage.clear();
    naturalMock.state = { status: "absent" };
    naturalMock.load.mockClear();
  });
  afterEach(() => {
    Reflect.deleteProperty(window, "speechSynthesis");
  });

  it("reads the guide with the built-in voice by default, highlighting each part", async () => {
    const speech = installSpeech();
    const user = userEvent.setup();
    render(<GuideReader text={GUIDE} />);
    expect(screen.getByRole("radio", { name: "Built-in" })).toHaveProperty("checked", true);
    expect(screen.getByText("4 parts")).toBeTruthy();
    // Only English voices are offered.
    expect(screen.getByRole("option", { name: "Samantha" })).toBeTruthy();
    expect(screen.queryByRole("option", { name: "Thomas" })).toBeNull();

    await user.click(screen.getByRole("button", { name: "Read aloud" }));
    expect(speech.said.map((u) => u.text)).toEqual(["Nerves."]);
    expect(screen.getByRole("heading", { name: "Nerves" }).className).toBe("is-reading");
    expect(screen.getByText("Part 1 of 4")).toBeTruthy();

    await speech.finish();
    expect(speech.said.map((u) => u.text)).toEqual(["Nerves.", "They carry signals."]);
    expect(screen.getByText("They carry signals.").className).toBe("is-reading");

    await user.click(screen.getByRole("button", { name: "Pause" }));
    expect(screen.getByRole("button", { name: "Resume" })).toBeTruthy();
    expect(screen.getByText("They carry signals.").className).toBe("is-reading");

    await user.click(screen.getByRole("button", { name: "Stop" }));
    expect(document.querySelector(".is-reading")).toBeNull();
    expect(naturalMock.load).not.toHaveBeenCalled();
  });

  it("uses the chosen speed and voice, and remembers them", async () => {
    const speech = installSpeech();
    const user = userEvent.setup();
    const { unmount } = render(<GuideReader text={GUIDE} />);
    await user.selectOptions(screen.getByLabelText("Speed"), "1.5");
    await user.selectOptions(screen.getByLabelText("Speaker"), "samantha");
    await user.click(screen.getByRole("button", { name: "Read aloud" }));
    expect(speech.said[0].rate).toBe(1.5);
    unmount();
    render(<GuideReader text={GUIDE} />);
    expect(screen.getByLabelText("Speed")).toHaveProperty("value", "1.5");
    expect(screen.getByLabelText("Speaker")).toHaveProperty("value", "samantha");
  });

  it("only downloads the natural voice when asked, and shows progress", async () => {
    installSpeech();
    const user = userEvent.setup();
    render(<GuideReader text={GUIDE} />);
    await user.click(screen.getByRole("radio", { name: "Natural" }));
    expect(await screen.findByText(/one-time download of about 115 MB/)).toBeTruthy();
    expect(naturalMock.load).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Read aloud" })).toHaveProperty("disabled", true);

    await user.click(screen.getByRole("button", { name: "Download natural voice (115 MB)" }));
    expect(naturalMock.load).toHaveBeenCalledOnce();
    act(() => naturalMock.emit({ status: "downloading", loaded: 46_000_000, total: 115_000_000 } as never));
    expect(screen.getByText("Downloading the natural voice: 46 of 115 MB")).toBeTruthy();
    act(() => naturalMock.emit({ status: "ready" }));
    expect(screen.getByRole("button", { name: "Read aloud" })).toHaveProperty("disabled", false);
    expect(screen.getByRole("button", { name: /Remove it/ })).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Read aloud" }));
    expect(naturalMock.unlock).toHaveBeenCalled();
  });

  it("can go back to the built-in voice instead of downloading", async () => {
    installSpeech();
    const user = userEvent.setup();
    render(<GuideReader text={GUIDE} />);
    await user.click(screen.getByRole("radio", { name: "Natural" }));
    await user.click(await screen.findByRole("button", { name: "Keep the built-in voice" }));
    expect(screen.getByRole("radio", { name: "Built-in" })).toHaveProperty("checked", true);
  });
});
