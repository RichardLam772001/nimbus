import { expect, test } from "@playwright/test";

const SHOTS = process.env.SHOTS ?? "test-results";

test("the GitHub Pages build works with no server", async ({ page }) => {
  const apiCalls: string[] = [];
  page.on("request", (r) => r.url().includes("/api/") && apiCalls.push(r.url()));

  await page.goto("/nimbus/");
  await expect(page.getByRole("link", { name: /Test 1/ })).toBeVisible();
  await expect(page.getByText("This version runs entirely in your browser")).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/home.png`, fullPage: true });

  // Deep links work (404.html fallback is simulated by preview's SPA fallback).
  await page.getByRole("link", { name: /Test 1/ }).click();
  await expect(page).toHaveURL(/\/nimbus\/decks\/1$/);
  await page.getByRole("tab", { name: "Questions" }).click();
  await expect(page.getByText("Which sequence correctly represents the three general functions of the nervous system?")).toBeVisible();

  // Study until the example question comes up, and answer it.
  await page.getByRole("link", { name: "Study and feed her" }).click();
  for (let i = 0; i < 40; i++) {
    await expect(page.getByText(new RegExp(`^Question ${i + 1} of`))).toBeVisible();
    const prompt = (await page.locator("#question-prompt").textContent()) ?? "";
    if (prompt.includes("three general functions")) break;
    if (await page.getByLabel("Your answer").count()) {
      await page.getByLabel("Your answer").fill("x");
      await page.getByRole("button", { name: "Check answer" }).click();
    } else {
      await page.locator(".choice").first().click();
    }
    await page.getByRole("button", { name: "Next question" }).click();
  }
  await page.getByRole("button", { name: /Sense, process, respond\./ }).click();
  // Kibble, or a pet if earlier right answers already filled her up.
  await expect(page.getByText(/gets a kibble|bonus kibble|so you earned her/)).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/answered.png`, fullPage: true });

  // It survives a reload, because it's in localStorage.
  const kibble = await page.locator(".kibble-count").textContent();
  await page.reload();
  await expect(page.locator(".kibble-count")).toHaveText(kibble!);

  // Study guide: copy the prompt, paste ChatGPT's reply, and it's still there after a reload.
  await page.goto("/nimbus/decks/1");
  await page.getByRole("tab", { name: "Study guide" }).click();
  await expect(page.getByLabel("Prompt for ChatGPT")).toHaveValue(/=== SOURCE:/);
  const guide = [
    "Here's your study guide:",
    "```markdown",
    "# The nervous system",
    "## What it does",
    "1. **Sense** changes inside and outside the body",
    "2. **Process** that information",
    "3. **Respond** with action",
    "## Nervous tissue",
    "- **Neurons** are the specialised cells that carry signals",
    "  - *Dendrites* receive signals; the **axon** sends them on",
    "- **Glia** support and protect neurons",
    "## Quick review",
    "- Sense, process, respond",
    "- Neurons signal; glia support",
    "```",
  ].join("\n");
  await page.getByLabel("ChatGPT's reply").fill(guide);
  await page.getByRole("button", { name: "Save study guide" }).click();
  await expect(page.getByRole("article", { name: "Study guide" }).getByRole("heading", { name: "What it does" })).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/guide.png`, fullPage: true });
  await page.reload();
  await page.getByRole("tab", { name: "Study guide" }).click();
  await expect(page.getByRole("article", { name: "Study guide" })).toContainText("Glia support and protect neurons");

  expect(apiCalls).toEqual([]);
});
