import type { ReactNode } from "react";

/**
 * Renders the Markdown that study guides are written in: headings, nested
 * bullet and numbered lists, paragraphs, quotes, rules, **bold**, *italic* and
 * `code`. It builds React elements directly, so pasted text can never inject HTML.
 */

type Block =
  | { type: "heading"; level: number; text: string }
  | { type: "paragraph"; text: string }
  | { type: "quote"; text: string }
  | { type: "rule" }
  | { type: "list"; ordered: boolean; items: Item[] };

interface Item {
  text: string;
  children: Block[];
}

const HEADING = /^(#{1,6})\s+(.*?)\s*#*\s*$/;
const LIST_ITEM = /^(\s*)([-*+•]|\d+[.)])\s+(.*)$/;
const RULE = /^\s*([-*_])(\s*\1){2,}\s*$/;

export function parseMarkdown(source: string): Block[] {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const blocks: Block[] = [];
  // Open lists, outermost first, with the indent each one started at.
  let stack: { indent: number; list: Extract<Block, { type: "list" }> }[] = [];
  let paragraph: string[] = [];

  const flushParagraph = () => {
    if (paragraph.length) blocks.push({ type: "paragraph", text: paragraph.join(" ") });
    paragraph = [];
  };
  const closeLists = () => {
    stack = [];
  };

  for (const line of lines) {
    if (!line.trim()) {
      flushParagraph();
      continue;
    }
    const item = LIST_ITEM.exec(line);
    if (item && !RULE.test(line)) {
      flushParagraph();
      const indent = item[1].replace(/\t/g, "  ").length;
      const ordered = /\d/.test(item[2]);
      while (stack.length && indent < stack[stack.length - 1].indent) stack.pop();
      const top = stack[stack.length - 1];
      if (!top) {
        const list: Extract<Block, { type: "list" }> = { type: "list", ordered, items: [] };
        blocks.push(list);
        stack = [{ indent, list }];
      } else if (indent > top.indent && top.list.items.length) {
        const parent = top.list.items[top.list.items.length - 1];
        const list: Extract<Block, { type: "list" }> = { type: "list", ordered, items: [] };
        parent.children.push(list);
        stack.push({ indent, list });
      }
      stack[stack.length - 1].list.items.push({ text: item[3], children: [] });
      continue;
    }
    // A line indented under a list item continues it.
    if (stack.length && /^\s+\S/.test(line) && !HEADING.test(line.trim())) {
      const top = stack[stack.length - 1].list;
      const last = top.items[top.items.length - 1];
      if (last) {
        last.text += " " + line.trim();
        continue;
      }
    }
    closeLists();
    const heading = HEADING.exec(line.trim());
    if (heading) {
      flushParagraph();
      blocks.push({ type: "heading", level: heading[1].length, text: heading[2] });
    } else if (RULE.test(line)) {
      flushParagraph();
      blocks.push({ type: "rule" });
    } else if (/^\s*>/.test(line)) {
      flushParagraph();
      blocks.push({ type: "quote", text: line.replace(/^\s*>\s?/, "") });
    } else {
      paragraph.push(line.trim());
    }
  }
  flushParagraph();
  return blocks;
}

const INLINE = /(\*\*[^*]+\*\*|__[^_]+__|`[^`]+`|\*[^*\s][^*]*\*)/g;

export function inline(text: string): ReactNode[] {
  return text.split(INLINE).map((part, i) => {
    if (/^\*\*[^*]+\*\*$/.test(part) || /^__[^_]+__$/.test(part)) return <strong key={i}>{part.slice(2, -2)}</strong>;
    if (/^`[^`]+`$/.test(part)) return <code key={i}>{part.slice(1, -1)}</code>;
    if (/^\*[^*\s][^*]*\*$/.test(part)) return <em key={i}>{part.slice(1, -1)}</em>;
    return part;
  });
}

/** Markdown with the formatting marks taken out, for reading aloud. */
export function plainText(text: string): string {
  return text
    .split(INLINE)
    .map((part) => {
      if (/^(\*\*|__)[^*_]+\1$/.test(part)) return part.slice(2, -2);
      if (/^`[^`]+`$/.test(part) || /^\*[^*\s][^*]*\*$/.test(part)) return part.slice(1, -1);
      return part;
    })
    .join("")
    .replace(/\s+/g, " ")
    .trim();
}

/** End a spoken line with punctuation so voices pause between lines. */
function sentence(text: string): string {
  const t = plainText(text);
  return !t || /[.!?:;…]["'”’)]*$/.test(t) ? t : `${t}.`;
}

function itemText(item: Item): string {
  const nested = item.children.flatMap((block) => (block.type === "list" ? block.items.map(itemText) : []));
  return [sentence(item.text), ...nested].filter(Boolean).join(" ");
}

/**
 * The guide split into the parts it is read aloud in: each heading, paragraph,
 * quote and top-level list item (with its sub-points). Part numbers match the
 * `data-part` attributes Markdown renders, so the part being read can be highlighted.
 */
export function speechParts(text: string): string[] {
  const parts: string[] = [];
  for (const block of parseMarkdown(text)) {
    if (block.type === "list") parts.push(...block.items.map(itemText));
    else if (block.type !== "rule") parts.push(sentence(block.text));
  }
  return parts;
}

function partProps(part: number | undefined, active: number | undefined) {
  if (part === undefined) return {};
  return { "data-part": part, className: part === active ? "is-reading" : undefined };
}

/**
 * Top-level blocks and top-level list items are numbered in the same order as
 * speechParts. Nested blocks get no number.
 */
function renderBlocks(blocks: Block[], key = "", active?: number): ReactNode[] {
  const top = key === "";
  let part = 0;
  return blocks.map((block, i) => {
    const k = `${key}${i}`;
    const own = top && block.type !== "list" && block.type !== "rule" ? partProps(part++, active) : {};
    switch (block.type) {
      case "heading": {
        // The page already has an h1, so guide headings start one level down.
        const Tag = (["h2", "h3", "h4", "h5", "h6", "h6"] as const)[block.level - 1];
        return (
          <Tag key={k} {...own}>
            {inline(block.text)}
          </Tag>
        );
      }
      case "paragraph":
        return (
          <p key={k} {...own}>
            {inline(block.text)}
          </p>
        );
      case "quote":
        return (
          <blockquote key={k} {...own}>
            {inline(block.text)}
          </blockquote>
        );
      case "rule":
        return <hr key={k} />;
      case "list": {
        const Tag = block.ordered ? "ol" : "ul";
        return (
          <Tag key={k}>
            {block.items.map((item, j) => (
              <li key={j} {...(top ? partProps(part++, active) : {})}>
                {inline(item.text)}
                {item.children.length > 0 && renderBlocks(item.children, `${k}-${j}-`)}
              </li>
            ))}
          </Tag>
        );
      }
    }
  });
}

export function Markdown({ text, className, active }: { text: string; className?: string; active?: number }) {
  return <div className={className}>{renderBlocks(parseMarkdown(text), "", active)}</div>;
}
