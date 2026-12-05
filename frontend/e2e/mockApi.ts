import type { Page, Route } from "@playwright/test";

/** An in-memory stand-in for the Django API, so e2e runs without a model key. */
const BREEDS = [
  ["nimbus", "Nimbus", "Silver tabby", 0, false],
  ["mochi", "Mochi", "Round fluffy white loaf", 0, false],
  ["biscuit", "Biscuit", "Orange tabby, always hungry", 0, false],
  ["pebble", "Pebble", "Grey and white, big fluffy tail", 0, false],
  ["toast", "Toast", "Tabby and white, loves lying down", 0, false],
  ["pepper", "Pepper", "Tuxedo", 10, false],
  ["nori", "Nori", "Calico", 20, false],
  ["latte", "Latte", "Siamese", 35, false],
  ["smoky", "Smoky", "Blue grey", 50, false],
  ["kinako", "Kinako", "Shiba pup with a green collar", 65, false],
  ["sky", "Sky", "Husky pup with blue eyes", 80, false],
  ["bean", "Bean", "Floppy-eared puppy", 95, false],
  ["waffle", "Waffle", "Corgi in a yellow bandana", 110, false],
  ["dumpling", "Dumpling", "Round white puffball pup", 125, false],
  ["maple", "Maple", "Wears a red panda hood", 150, true],
  ["yuzu", "Yuzu", "Soaking in a hot spring", 200, true],
  ["chomp", "Chomp", "Wears a shark costume", 250, true],
] as const;

export async function mockApi(page: Page, { totalCorrect = 0, llmConfigured = true } = {}) {
  const progress = { kibble_total: totalCorrect, streak: 0, best_streak: 0, total_correct: totalCorrect, total_wrong: 0, active_cat: "nimbus", pets_banked: 0 };
  const happiness: Record<string, number> = {};
  const pets: Record<string, number> = {};
  const fullness: Record<string, number> = {
    nimbus: 30, mochi: 15, biscuit: 60, pebble: 50, toast: 92, pepper: 95, nori: 45, latte: 70, smoky: 20,
    kinako: 65, sky: 40, bean: 18, waffle: 55, dumpling: 80, maple: 55, yuzu: 92, chomp: 40,
  };
  const cat = (key: string, mood?: string) => {
    const [, name, description, unlock_at, fancy] = BREEDS.find((b) => b[0] === key)!;
    const unlocked = progress.total_correct >= unlock_at;
    const f = fullness[key];
    return {
      key, name, description, unlock_at, fancy, unlocked,
      fullness: unlocked ? f : null,
      mood: !unlocked ? "locked" : mood ?? (f < 25 ? "hungry" : f >= 90 ? "full" : "content"),
      kibble_eaten: 0,
      happiness: unlocked ? (happiness[key] ?? 50) : null,
      pets: pets[key] ?? 0,
    };
  };
  const cats = () => ({ progress, cats: BREEDS.map((b) => cat(b[0])) });
  const decks: any[] = [];

  const deck = (title: string) => ({
    id: 1,
    title,
    created_at: "2026-12-01T10:00:00Z",
    include_mc: true,
    include_fill: true,
    question_count: 2,
    kept_count: 2,
    left_out_count: 2,
    guide: "",
    sources: [{ id: 1, name: "lecture.vtt", kind: "transcript", chars: 200 }],
    points: [
      { id: 1, kept: true, point: "Osmosis moves water toward higher solute concentration.", excerpt: "water goes where there's more stuff dissolved", source: "lecture.vtt", topic: "Osmosis", reason: "", category: "" },
      { id: 2, kept: false, point: "", excerpt: "Fun fact, my cat hates baths", source: "lecture.vtt", topic: "", reason: "The professor said this won't be on the exam.", category: "not_on_exam" },
      { id: 3, kept: true, point: "ATP is made in the mitochondria.", excerpt: "the mitochondria make ATP", source: "Pasted text", topic: "Cells", reason: "", category: "" },
      { id: 4, kept: false, point: "", excerpt: "Office hours move to Friday", source: "Pasted text", topic: "", reason: "Course logistics.", category: "logistics" },
    ],
    questions: [
      { id: 11, kind: "mc", prompt: "Where is ATP made?", choices: ["Nucleus", "Mitochondria", "Ribosome", "Vacuole"], answer: "Mitochondria", explanation: "Cellular respiration happens in the mitochondria.", topic: "Cells", times_seen: 0, times_correct: 0 },
      { id: 12, kind: "fill", prompt: "Water moves toward higher ____ concentration.", choices: [], answer: "solute", explanation: "That's osmosis.", topic: "Osmosis", times_seen: 0, times_correct: 0 },
    ],
  });

  const json = (route: Route, body: unknown, status = 200) =>
    route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

  await page.route("**/api/**", async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname.replace(/^\/api/, "");
    const method = req.method();

    if (path === "/health")
      return json(route, { ok: true, model: "mock", llm_configured: llmConfigured, access_code_required: false });
    if (path === "/decks/prompt") {
      const prompt = "You are helping a student prepare for an exam... PART 1: SORT THE MATERIAL ... ```json ...";
      return json(route, { prompt, chars: prompt.length, sources: [{ name: "Pasted text", kind: "notes", text: "notes" }] });
    }
    if (path === "/decks/import") {
      const body = req.postDataJSON();
      if (!String(body.reply).includes("```json")) {
        return json(route, { detail: "Couldn't find the study set in that reply. Paste ChatGPT's whole answer." }, 400);
      }
      decks.splice(0, decks.length, deck(body.title));
      return json(route, decks[0], 201);
    }
    if (path === "/cats") return json(route, cats());
    const feed = /^\/cats\/(\w+)\/feed-next$/.exec(path);
    if (feed) {
      progress.active_cat = feed[1];
      return json(route, cats());
    }
    const pet = /^\/cats\/(\w+)\/pet$/.exec(path);
    if (pet) {
      if (progress.pets_banked < 1) return json(route, { detail: "Answer a question right to earn another pet." }, 400);
      progress.pets_banked -= 1;
      happiness[pet[1]] = Math.min(100, (happiness[pet[1]] ?? 50) + 10);
      pets[pet[1]] = (pets[pet[1]] ?? 0) + 1;
      return json(route, { kind: req.postDataJSON().kind, cat: cat(pet[1], "happy"), progress });
    }
    if (path === "/decks/1/questions/prompt") {
      const count = new URL(req.url()).searchParams.get("count");
      const prompt = `Write ${count} questions... QUESTIONS THE STUDENT ALREADY HAS\n- Where is ATP made? ... \`\`\`json`;
      return json(route, { prompt, chars: prompt.length });
    }
    if (path === "/decks/1/questions" && method === "PUT") {
      const text = String(req.postDataJSON().reply);
      const match = /\{[\s\S]*\}/.exec(text);
      if (!match) return json(route, { detail: "Couldn't find the questions in that reply." }, 400);
      if (!decks[0]) decks.push(deck("Bio midterm"));
      const d = decks[0];
      const seen = new Set(d.questions.map((q: any) => q.prompt));
      let added = 0;
      for (const q of JSON.parse(match[0]).questions) {
        if (seen.has(q.prompt)) continue;
        d.questions.push({ id: 100 + d.questions.length, kind: q.type, prompt: q.prompt, choices: q.choices ?? [], answer: q.answer, explanation: q.explanation ?? "", topic: "", times_seen: 0, times_correct: 0 });
        added++;
      }
      d.question_count = d.questions.length;
      return json(route, { added, deck: d });
    }
    if (path === "/decks" && method === "GET") return json(route, decks);
    if (path === "/decks" && method === "POST") {
      const body = req.postData() ?? "";
      const title = /name="title"\r\n\r\n([^\r]*)/.exec(body)?.[1] ?? "Untitled";
      decks.splice(0, decks.length, deck(title));
      return json(route, decks[0], 201);
    }
    if (path === "/decks/1/guide/prompt") {
      const prompt = "You write study guides... ## Quick review ... ```markdown";
      return json(route, { prompt, chars: prompt.length });
    }
    if (path === "/decks/1/guide" && method === "PUT") {
      const text = String(req.postDataJSON().guide);
      const match = /```(?:markdown|md)?\s*\n([\s\S]*?)\n?```/i.exec(text);
      if (!decks[0]) decks.push(deck("Bio midterm"));
      decks[0].guide = (match ? match[1] : text).trim();
      return json(route, decks[0]);
    }
    if (path === "/decks/1") return json(route, decks[0] ?? deck("Bio midterm"));
    const answer = /^\/questions\/(\d+)\/answer$/.exec(path);
    if (answer) {
      const q = (decks[0] ?? deck("x")).questions.find((x: any) => x.id === Number(answer[1]));
      const given = String(req.postDataJSON().answer).trim().toLowerCase();
      const correct = given === q.answer.toLowerCase() || given === "solutes";
      const before = progress.total_correct;
      progress.streak = correct ? progress.streak + 1 : 0;
      const full = fullness[progress.active_cat] >= 90;
      const kibble = correct && !full ? 1 : 0;
      const petsEarned = correct && full ? 1 : 0;
      progress.kibble_total += kibble;
      progress.pets_banked += petsEarned;
      progress.total_correct += correct ? 1 : 0;
      progress.total_wrong += correct ? 0 : 1;
      fullness[progress.active_cat] = Math.min(100, fullness[progress.active_cat] + kibble * 6);
      const unlocked = BREEDS.filter((b) => before < b[3] && b[3] <= progress.total_correct).map((b) => cat(b[0]));
      return json(route, {
        correct,
        answer: q.answer,
        explanation: q.explanation,
        kibble_earned: kibble,
        pets_earned: petsEarned,
        cat: cat(progress.active_cat, correct ? "happy" : "sad"),
        progress,
        unlocked,
      });
    }
    return json(route, { detail: "Not found." }, 404);
  });
}
