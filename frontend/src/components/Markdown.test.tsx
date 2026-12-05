import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { guideSections, Markdown, parseMarkdown, plainText, speechParts, spokenText } from "./Markdown";

const GUIDE = `# The nervous system

## Functions
The nervous system has three jobs:
1. **Sense** changes inside and outside the body
2. **Process** the information
3. **Respond** with action

## Cells
- **Neurons** carry signals
  - *Dendrites* receive them
  - The \`axon\` sends them on
- **Glia** support neurons

> The professor said this will be on the exam.

---

## Quick review
- Sense, process, respond`;

describe("Markdown", () => {
  it("renders headings one level below the page title, lists, nesting and emphasis", () => {
    const { container } = render(<Markdown text={GUIDE} />);
    expect([...container.querySelectorAll("h2, h3")].map((h) => `${h.tagName}:${h.textContent}`)).toEqual([
      "H2:The nervous system",
      "H3:Functions",
      "H3:Cells",
      "H3:Quick review",
    ]);
    expect(container.querySelectorAll("ol > li")).toHaveLength(3);
    expect(container.querySelector("ol > li strong")?.textContent).toBe("Sense");
    const nested = container.querySelectorAll("ul > li > ul > li");
    expect(nested).toHaveLength(2);
    expect(nested[0].querySelector("em")?.textContent).toBe("Dendrites");
    expect(nested[1].querySelector("code")?.textContent).toBe("axon");
    expect(container.querySelector("blockquote")?.textContent).toContain("will be on the exam");
    expect(container.querySelector("hr")).not.toBeNull();
  });

  it("never turns pasted text into HTML", () => {
    const { container } = render(<Markdown text={'# Hi <img src=x onerror="alert(1)">\n- <script>alert(1)</script>'} />);
    expect(container.querySelector("img, script")).toBeNull();
    expect(container.textContent).toContain("<script>alert(1)</script>");
  });

  it("joins wrapped lines into one list item or paragraph", () => {
    const blocks = parseMarkdown("- first line\n  continues here\n\nA paragraph\nthat wraps.");
    expect(blocks).toEqual([
      { type: "list", ordered: false, items: [{ text: "first line continues here", children: [] }] },
      { type: "paragraph", text: "A paragraph that wraps." },
    ]);
  });

  it("splits the guide into spoken parts that match the numbered parts on screen", () => {
    const parts = speechParts(GUIDE);
    expect(parts).toEqual([
      "The nervous system.",
      "Functions.",
      "The nervous system has three jobs:",
      "Sense changes inside and outside the body.",
      "Process the information.",
      "Respond with action.",
      "Cells.",
      "Neurons carry signals. Dendrites receive them. The axon sends them on.",
      "Glia support neurons.",
      "The professor said this will be on the exam.",
      "Quick review.",
      "Sense, process, respond.",
    ]);
    const { container } = render(<Markdown text={GUIDE} active={7} />);
    const numbered = [...container.querySelectorAll("[data-part]")];
    expect(numbered.map((el) => Number(el.getAttribute("data-part")))).toEqual(parts.map((_, i) => i));
    // Nested items belong to their parent's part, so they get no number of their own.
    expect(container.querySelectorAll("li li[data-part]")).toHaveLength(0);
    const reading = container.querySelectorAll(".is-reading");
    expect(reading).toHaveLength(1);
    expect(reading[0].textContent).toMatch(/^Neurons carry signals/);
  });

  it("takes the formatting marks out of spoken text", () => {
    expect(plainText("**Bold**, __also bold__, *italic* and `code`")).toBe("Bold, also bold, italic and code");
    expect(plainText("2 * 3 * 4")).toBe("2 * 3 * 4");
  });

  it("reads text the way a person would say it", () => {
    expect(spokenText("1. Nervous System Overview")).toBe("Nervous System Overview");
    expect(spokenText("2.3 Reflex arcs")).toBe("Reflex arcs");
    expect(spokenText("IV. The cortex")).toBe("The cortex");
    expect(spokenText("Stimulus → receptor → brain")).toBe("Stimulus to receptor to brain");
    expect(spokenText("Fight vs. flight, e.g. running & hiding 🏃")).toBe("Fight versus flight, for example running and hiding");
    expect(spokenText("~31 pairs, i.e. one per segment")).toBe("about 31 pairs, that is one per segment");
    expect(spokenText("A group of neurons")).toBe("A group of neurons");
    expect(spokenText("12 pairs of cranial nerves")).toBe("12 pairs of cranial nerves");
  });

  it("folds the guide into sections, keeping a lone title above them", () => {
    const { intro, sections } = guideSections(parseMarkdown(GUIDE));
    expect(intro).toEqual([{ type: "heading", level: 1, text: "The nervous system" }]);
    expect(sections.map((s) => [s.heading.text, s.start, s.parts])).toEqual([
      ["Functions", 1, 5],
      ["Cells", 6, 4],
      ["Quick review", 10, 2],
    ]);
    // Sections cover every spoken part after the intro, in order.
    expect(sections.reduce((n, s) => n + s.parts, 1)).toBe(speechParts(GUIDE).length);
  });
});
