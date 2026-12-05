import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CatPicker } from "./CatPicker";
import { CatProvider } from "../lib/catContext";
import { api } from "../api";
import type { Cat, CatsResponse } from "../types";

const cat = (over: Partial<Cat>): Cat => ({
  key: "nimbus", name: "Nimbus", description: "Silver tabby", unlock_at: 0, fancy: false,
  unlocked: true, fullness: 50, mood: "content", kibble_eaten: 0, happiness: 50, pets: 0, ...over,
});

const response = (active: string): CatsResponse => ({
  progress: { kibble_total: 3, streak: 0, best_streak: 2, total_correct: 3, total_wrong: 1, active_cat: active, pets_banked: 0 },
  cats: [
    cat({}),
    cat({ key: "mochi", name: "Mochi", fullness: 10, mood: "hungry" }),
    cat({ key: "chomp", name: "Chomp", description: "Wears a shark costume", unlock_at: 200, fancy: true, unlocked: false, fullness: null, mood: "locked" }),
  ],
});

afterEach(() => vi.restoreAllMocks());

describe("CatPicker", () => {
  it("shows who's eating, who's hungry, and what's left to unlock", async () => {
    vi.spyOn(api, "cats").mockResolvedValue(response("nimbus"));
    render(<CatProvider><CatPicker /></CatProvider>);
    expect(await screen.findByText("Eating your right answers")).toBeTruthy();
    expect(screen.getByText("Hungry")).toBeTruthy();
    expect(screen.getByText(/197 more right answers to unlock/)).toBeTruthy();
    expect(screen.getByText("Wears a shark costume")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Feed Chomp" })).toBeNull();
  });

  it("switches which cat gets fed", async () => {
    vi.spyOn(api, "cats").mockResolvedValue(response("nimbus"));
    const feed = vi.spyOn(api, "feedNext").mockResolvedValue(response("mochi"));
    render(<CatProvider><CatPicker /></CatProvider>);
    await userEvent.click(await screen.findByRole("button", { name: "Feed Mochi" }));
    expect(feed).toHaveBeenCalledWith("mochi");
    await waitFor(() => expect(screen.getByRole("button", { name: "Feed Nimbus" })).toBeTruthy());
  });
});
