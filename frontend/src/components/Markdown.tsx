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

function renderBlocks(blocks: Block[], key = ""): ReactNode[] {
  return blocks.map((block, i) => {
    const k = `${key}${i}`;
    switch (block.type) {
      case "heading": {
        // The page already has an h1, so guide headings start one level down.
        const Tag = (["h2", "h3", "h4", "h5", "h6", "h6"] as const)[block.level - 1];
        return <Tag key={k}>{inline(block.text)}</Tag>;
      }
      case "paragraph":
        return <p key={k}>{inline(block.text)}</p>;
      case "quote":
        return <blockquote key={k}>{inline(block.text)}</blockquote>;
      case "rule":
        return <hr key={k} />;
      case "list": {
        const Tag = block.ordered ? "ol" : "ul";
        return (
          <Tag key={k}>
            {block.items.map((item, j) => (
              <li key={j}>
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

export function Markdown({ text, className }: { text: string; className?: string }) {
  return <div className={className}>{renderBlocks(parseMarkdown(text))}</div>;
}
