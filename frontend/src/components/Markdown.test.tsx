import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Markdown, parseMarkdown } from "./Markdown";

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
});
