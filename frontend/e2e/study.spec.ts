import { expect, test, type Page } from "@playwright/test";
import { mockApi } from "./mockApi";

test("empty home invites you to upload", async ({ page }) => {
  await mockApi(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Make your first study set" })).toBeVisible();
  await expect(page.locator(".cat-panel").getByRole("img", { name: "Nimbus is content" })).toBeVisible();
});

test("upload, review what was kept and left out, then study and feed the cat", async ({ page }) => {
  await mockApi(page);
  await page.goto("/new");
  await page.getByLabel("Name").fill("Bio midterm");
  await page.getByTestId("file-input").setInputFiles({
    name: "lecture.vtt",
    mimeType: "text/vtt",
    buffer: Buffer.from("WEBVTT\n\n00:00:01.000 --> 00:00:03.000\nWater goes where there's more stuff dissolved.\n"),
  });
  await expect(page.locator(".file-list").getByText("Lecture transcript")).toBeVisible();
  await page.getByLabel("Or paste text").fill("The mitochondria make ATP. Office hours move to Friday.");
  await page.getByRole("button", { name: "Make study set" }).click();

  // Review: kept points are highlighted, left-out ones struck through with a reason.
  await expect(page.getByRole("heading", { name: "Bio midterm" })).toBeVisible();
  await expect(page.locator("mark", { hasText: "Osmosis moves water" })).toBeVisible();
  await expect(page.locator("del", { hasText: "my cat hates baths" })).toBeVisible();
  await expect(page.getByText("The professor said this won't be on the exam.")).toBeVisible();

  await page.getByRole("radio", { name: /Left out/ }).click();
  await expect(page.locator(".markup mark")).toHaveCount(0);
  await expect(page.locator(".markup del")).toHaveCount(2);

  await page.getByRole("tab", { name: "Questions" }).click();
  await expect(page.getByText("Where is ATP made?")).toBeVisible();

  // Study: answer both questions, one right and one wrong.
  await page.getByRole("link", { name: "Study and feed her" }).click();
  for (let i = 0; i < 2; i++) {
    const prompt = page.locator("#question-prompt");
    if ((await prompt.textContent())?.includes("ATP")) {
      await page.getByRole("button", { name: /Mitochondria/ }).click();
      await expect(page.getByRole("status").filter({ hasText: "Nimbus gets a kibble" })).toBeVisible();
      await expect(page.locator(".cat-stage .pixel-cat--happy")).toBeVisible();
    } else {
      await page.getByLabel("Your answer").fill("sugar");
      await page.getByRole("button", { name: "Check answer" }).click();
      await expect(page.getByText("The answer is “solute”")).toBeVisible();
      await expect(page.locator(".cat-stage .pixel-cat--sad")).toBeVisible();
    }
    await page.getByRole("button", { name: "Next question" }).click();
    if (i === 0) await expect(page.getByText(/Question 2 of/)).toBeVisible();
  }

  // The miss comes back once at the end.
  await expect(page.getByText(", a second try")).toBeVisible();
  await page.getByLabel("Your answer").fill("solute");
  await page.getByRole("button", { name: "Check answer" }).click();
  await page.getByRole("button", { name: "Next question" }).click();

  await expect(page.getByRole("heading", { name: "1 of 2 right the first time" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Retry the 1 I missed" })).toBeVisible();
  await expect(page.getByText("2 kibble", { exact: true })).toBeVisible();
});

test("pick which cat to feed, and unlock a new one by answering", async ({ page }) => {
  await mockApi(page, { totalCorrect: 9 });
  await page.goto("/");
  await expect(page.getByRole("img", { name: "Pepper, locked" })).toBeVisible();
  await expect(page.getByText("1 more right answer to unlock")).toBeVisible();

  await page.getByRole("button", { name: "Feed Mochi" }).click();
  await expect(page.locator(".cat-card.is-active")).toContainText("Mochi");

  await page.goto("/decks/1/study");
  await page.locator("#question-prompt").waitFor();
  if ((await page.locator("#question-prompt").textContent())?.includes("ATP")) {
    await page.getByRole("button", { name: /Mitochondria/ }).click();
  } else {
    await page.getByLabel("Your answer").fill("solute");
    await page.getByRole("button", { name: "Check answer" }).click();
  }
  await expect(page.getByText("Mochi gets a kibble")).toBeVisible();

  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "You unlocked Pepper" })).toBeVisible();
  await dialog.getByRole("button", { name: "Feed Pepper next" }).click();
  await expect(page.getByRole("radio", { name: "Feed Pepper" })).toHaveAttribute("aria-checked", "true");
});

test("make a study set through ChatGPT when there's no API key", async ({ page, context, browserName }) => {
  if (browserName === "chromium") await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await mockApi(page, { llmConfigured: false });
  await page.goto("/new");
  await expect(page.getByRole("radio", { name: /In the app/ })).toBeDisabled();
  await expect(page.getByRole("radio", { name: /With ChatGPT/ })).toBeChecked();

  await page.getByLabel("Name").fill("Bio midterm");
  await page.getByLabel("Or paste text").fill("The mitochondria make ATP.");
  await page.getByRole("button", { name: "Get ChatGPT prompt" }).click();

  await expect(page.getByRole("heading", { name: "Make “Bio midterm” with ChatGPT" })).toBeVisible();
  await expect(page.getByLabel("Prompt for ChatGPT")).toHaveValue(/SORT THE MATERIAL/);
  await page.getByRole("button", { name: "Copy prompt" }).click();
  await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Open ChatGPT" })).toHaveAttribute("href", "https://chatgpt.com/");

  await page.getByLabel("ChatGPT's reply").fill("Sorry, I can't do that.");
  await page.getByRole("button", { name: "Make study set" }).click();
  await expect(page.getByRole("alert")).toContainText("Paste ChatGPT's whole answer");

  await page.getByLabel("ChatGPT's reply").fill('Here you go:\n```json\n{"kept": [], "questions": []}\n```');
  await page.getByRole("button", { name: "Make study set" }).click();
  await expect(page.getByRole("heading", { name: "Bio midterm" })).toBeVisible();
  await expect(page.locator(".markup mark", { hasText: "Osmosis moves water" })).toBeVisible();
});

test("make a study guide with ChatGPT and read it", async ({ page }) => {
  await mockApi(page, { llmConfigured: false });
  await page.goto("/decks/1");
  await page.getByRole("tab", { name: "Study guide" }).click();
  await expect(page.getByRole("heading", { name: "Make a study guide" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Write it in the app" })).toHaveCount(0);
  await expect(page.getByLabel("Prompt for ChatGPT")).toHaveValue(/Quick review/);

  const reply = "Sure!\n```markdown\n# Osmosis\n## Key ideas\n- **Osmosis** moves water toward higher solute concentration\n## Quick review\n- Water follows solute\n```";
  await page.getByLabel("ChatGPT's reply").fill(reply);
  await page.getByRole("button", { name: "Save study guide" }).click();

  const guide = page.getByRole("article", { name: "Study guide" });
  await expect(guide.getByRole("heading", { name: "Osmosis" })).toBeVisible();
  await expect(guide.locator("strong", { hasText: "Osmosis" })).toBeVisible();
  await expect(guide).not.toContainText("Sure!");
  await expect(page.getByRole("button", { name: "Make a new study guide" })).toBeVisible();
});

/** A stand-in for the browser's voices, so the tests are the same on every machine. Each line takes `ms` to "say". */
async function fakeVoices(page: Page, ms = 1000) {
  await page.addInitScript((ms) => {
    const said: string[] = [];
    (window as unknown as { said: string[] }).said = said;
    let current: SpeechSynthesisUtterance | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const synth = {
      speaking: false,
      pending: false,
      getVoices: () => [],
      addEventListener() {},
      removeEventListener() {},
      speak(u: SpeechSynthesisUtterance) {
        current = u;
        said.push(u.text);
        timer = setTimeout(() => u.onend?.(new Event("end") as SpeechSynthesisEvent), ms);
      },
      cancel() {
        clearTimeout(timer);
        const u = current;
        current = null;
        u?.onerror?.({ error: "interrupted" } as SpeechSynthesisErrorEvent);
      },
    };
    Object.defineProperty(window, "speechSynthesis", { value: synth });
  }, ms);
}

test("listen to the study guide with the built-in voice; the natural voice downloads only when asked", async ({ page }) => {
  await fakeVoices(page);
  const modelRequests: string[] = [];
  await page.route(/huggingface\.co|hf\.co/, (route) => {
    modelRequests.push(route.request().url());
    return route.abort();
  });

  await mockApi(page, { llmConfigured: false });
  await page.goto("/decks/1");
  await page.getByRole("tab", { name: "Study guide" }).click();
  const reply = "```markdown\n# Osmosis\n## Key ideas\n- **Osmosis** moves water toward higher solute concentration\n- Cells swell in pure water\n```";
  await page.getByLabel("ChatGPT's reply").fill(reply);
  await page.getByRole("button", { name: "Save study guide" }).click();

  const guide = page.getByRole("article", { name: "Study guide" });
  await expect(page.getByRole("radio", { name: "Built-in" })).toBeChecked();
  await page.getByRole("button", { name: "Read aloud" }).click();
  await expect(guide.locator(".is-reading")).toHaveText("Osmosis");
  await expect(guide.locator(".is-reading")).toHaveText(/Osmosis moves water/);
  await page.getByRole("button", { name: "Pause" }).click();
  await expect(page.getByRole("button", { name: "Resume" })).toBeVisible();
  await expect(guide.locator(".is-reading")).toHaveText(/Osmosis moves water/);
  await page.getByRole("button", { name: "Next" }).click();
  await expect(guide.locator(".is-reading")).toHaveText("Cells swell in pure water");
  await page.getByRole("button", { name: "Resume" }).click();
  await expect(page.getByText("4 parts")).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { said: string[] }).said)).toEqual([
    "Osmosis.",
    "Key ideas.",
    "Osmosis moves water toward higher solute concentration.",
    "Cells swell in pure water.",
  ]);

  // Choosing the natural voice explains the download; nothing is fetched until the button is pressed.
  await page.getByRole("radio", { name: "Natural" }).check();
  await expect(page.getByText(/one-time download of about 115 MB/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Read aloud" })).toBeDisabled();
  await page.waitForTimeout(500);
  expect(modelRequests).toEqual([]);
  await page.getByRole("button", { name: "Download natural voice (115 MB)" }).click();
  await expect(page.getByRole("alert")).toContainText("The download didn't finish");
  expect(modelRequests.length).toBeGreaterThan(0);
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();

  // The choice is remembered, and the built-in voice is one click away.
  await page.reload();
  await page.getByRole("tab", { name: "Study guide" }).click();
  await expect(page.getByRole("radio", { name: "Natural" })).toBeChecked();
  await page.getByRole("button", { name: "Keep the built-in voice" }).click();
  await expect(page.getByRole("radio", { name: "Built-in" })).toBeChecked();
});

test("fold sections, play just one, and get cheered on by the cats", async ({ page }) => {
  await fakeVoices(page, 300);
  await mockApi(page, { llmConfigured: false });
  await page.goto("/decks/1");
  await page.getByRole("tab", { name: "Study guide" }).click();
  const reply = [
    "```markdown",
    "# The nervous system",
    "## 1. Cells",
    "- **Neurons** carry signals",
    "- Glia support neurons",
    "## 2. Pathways",
    "- Stimulus → receptor → brain",
    "```",
  ].join("\n");
  await page.getByLabel("ChatGPT's reply").fill(reply);
  await page.getByRole("button", { name: "Save study guide" }).click();

  const guide = page.getByRole("article", { name: "Study guide" });
  const cells = guide.getByRole("button", { name: "1. Cells", exact: true });
  await expect(cells).toHaveAttribute("aria-expanded", "true");
  await cells.click();
  await expect(cells).toHaveAttribute("aria-expanded", "false");
  await expect(guide.getByText("Glia support neurons")).toBeHidden();
  await page.getByRole("button", { name: "Expand all" }).click();
  await expect(guide.getByText("Glia support neurons")).toBeVisible();

  // Play only the second section: it is read, and reading stops at its end.
  await guide.getByRole("button", { name: "Play this section: 2. Pathways" }).click();
  await expect(guide.getByRole("button", { name: "Stop" })).toBeVisible();
  await expect(page.getByText(/in this section/)).toBeVisible();
  await expect(guide.getByRole("button", { name: "Stop" })).toHaveCount(0, { timeout: 5000 });
  expect(await page.evaluate(() => (window as unknown as { said: string[] }).said)).toEqual([
    "Pathways.",
    "Stimulus to receptor to brain.",
  ]);

  // A cat waits at the end of each section, and says something new when petted.
  const cat = guide.locator(".cheer-cat").first();
  await cat.scrollIntoViewIfNeeded();
  const before = await cat.locator(".cheer-cat__bubble").textContent();
  await cat.getByRole("button", { name: /^Pet / }).click();
  await expect(cat.locator(".cheer-cat__bubble")).not.toHaveText(before ?? "");
});

test("a full cat earns pets instead of kibble, and you choose how to pet her", async ({ page }) => {
  await mockApi(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Feed Toast" }).click();
  await page.goto("/decks/1/study");
  await expect(page.getByText(/right answers earn her pets instead/)).toBeVisible();

  const prompt = page.locator("#question-prompt");
  if ((await prompt.textContent())?.includes("ATP")) await page.getByRole("button", { name: /Mitochondria/ }).click();
  else {
    await page.getByLabel("Your answer").fill("solute");
    await page.getByRole("button", { name: "Check answer" }).click();
  }
  await expect(page.getByRole("status").filter({ hasText: "Toast is too full to eat, so you earned her a pet" })).toBeVisible();

  const panel = page.getByRole("region", { name: /Toast, the cat you're feeding/ });
  await expect(panel.getByText("You earned a pet.")).toBeVisible();
  await expect(panel.getByRole("meter", { name: "How happy she is" })).toHaveAttribute("aria-valuenow", "50");
  await panel.getByRole("button", { name: "Belly rub" }).click();
  await expect(panel.locator(".speech")).toContainText("It's a trap");
  await expect(panel.getByRole("meter", { name: "How happy she is" })).toHaveAttribute("aria-valuenow", "60");
  await expect(panel.getByRole("button", { name: "Belly rub" })).toHaveCount(0);
});

test("add more questions to a study set through ChatGPT", async ({ page }) => {
  await mockApi(page, { llmConfigured: false });
  await page.goto("/decks/1");
  await page.getByRole("tab", { name: "Questions" }).click();
  await page.getByRole("button", { name: "More questions" }).click();

  const dialog = page.getByRole("dialog", { name: /More questions for/ });
  await expect(dialog.getByLabel("Prompt for ChatGPT")).toHaveValue(/Write 10 questions/);
  await dialog.getByLabel("How many").selectOption("5");
  await expect(dialog.getByLabel("Prompt for ChatGPT")).toHaveValue(/Write 5 questions/);

  const fresh = { type: "mc", prompt: "Which organelle makes ATP?", choices: ["Golgi", "Mitochondrion", "Lysosome", "Nucleus"], answer: "Mitochondrion" };
  const repeat = { type: "mc", prompt: "Where is ATP made?", choices: ["Nucleus", "Mitochondria", "Ribosome", "Vacuole"], answer: "Mitochondria" };
  await dialog.getByLabel("ChatGPT's reply").fill(JSON.stringify({ questions: [repeat] }));
  await dialog.getByRole("button", { name: "Add these questions" }).click();
  await expect(dialog.getByRole("alert")).toContainText("already has");

  await dialog.getByLabel("ChatGPT's reply").fill("```json\n" + JSON.stringify({ questions: [fresh, repeat] }) + "\n```");
  await dialog.getByRole("button", { name: "Add these questions" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("status").filter({ hasText: "Added 1 new question" })).toBeVisible();
  await expect(page.getByText("Which organelle makes ATP?")).toBeVisible();
  await expect(page.getByText("3 questions", { exact: true })).toBeVisible();
});

