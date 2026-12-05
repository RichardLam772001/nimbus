import { useEffect, useRef, useState } from "react";
import { cheerLine, doneLine } from "../lib/catLines";
import type { Cat } from "../types";
import { headingTag, inline, renderBlocks, type Block, type GuideSection } from "./Markdown";
import { PixelCat } from "./PixelCat";

type Mascot = Pick<Cat, "key" | "name">;

interface Props {
  intro: Block[];
  sections: GuideSection[];
  /** The part being read, if any. */
  active?: number;
  collapsed: Set<number>;
  onToggle: (section: number) => void;
  /** The section being played on its own, if one is. */
  playing: number | null;
  onPlay: (section: number) => void;
  onStop: () => void;
  cats: Mascot[];
  /** How many times each section has been read to the end, so its cat can celebrate. */
  finished: Record<number, number>;
}

/** The study guide, folded into sections that each open, close and play on their own, with a cat after each. */
export function GuideSections({ intro, sections, active, collapsed, onToggle, playing, onPlay, onStop, cats, finished }: Props) {
  return (
    <>
      {renderBlocks(intro, "intro", active)}
      {sections.map((section, i) => {
        const open = !collapsed.has(i);
        const Tag = headingTag(section.heading.level);
        const title = section.heading.text;
        const reading = active !== undefined && active >= section.start && active < section.start + section.parts;
        const body = `guide-section-${i}`;
        const cat = cats[i % Math.max(cats.length, 1)];
        return (
          <section key={i} className={`guide-section${open ? "" : " is-collapsed"}${reading ? " is-current" : ""}`}>
            <div className="guide-section__head">
              <Tag data-part={section.start} className={active === section.start ? "is-reading" : undefined}>
                <button type="button" className="guide-section__toggle" aria-expanded={open} aria-controls={body} onClick={() => onToggle(i)}>
                  <span className="guide-section__chevron" aria-hidden="true" />
                  {inline(title)}
                </button>
              </Tag>
              {playing === i ? (
                <button type="button" className="button small guide-section__play is-playing" onClick={onStop}>
                  Stop
                </button>
              ) : (
                <button
                  type="button"
                  className="button small guide-section__play"
                  aria-label={`Play this section: ${title.replace(/[*_`]/g, "")}`}
                  onClick={() => onPlay(i)}
                >
                  Play
                </button>
              )}
            </div>
            <div id={body} className="guide-section__body" hidden={!open}>
              {renderBlocks(section.blocks, `s${i}x`, active, section.start + 1)}
              {cat && <CheerCat cat={cat} turn={i} finished={finished[i] ?? 0} side={i % 2 ? "left" : "right"} />}
            </div>
          </section>
        );
      })}
    </>
  );
}

/** A cat at the end of a section with something encouraging to say. Pet her for another line. */
function CheerCat({ cat, turn, finished, side }: { cat: Mascot; turn: number; finished: number; side: "left" | "right" }) {
  const [pets, setPets] = useState(0);
  const [happy, setHappy] = useState<"pet" | "done" | null>(null);
  const [seen, setSeen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const timer = useRef<number | undefined>(undefined);

  const cheer = (why: "pet" | "done") => {
    setHappy(why);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setHappy(null), 4000);
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);

  // The section was just read to the end.
  useEffect(() => {
    if (finished > 0) cheer("done");
  }, [finished]);

  // She hops in the first time she scrolls into view.
  useEffect(() => {
    const el = box.current;
    if (!el || typeof IntersectionObserver === "undefined") return setSeen(true);
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        setSeen(true);
        observer.disconnect();
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const line = happy === "done" ? doneLine(finished + turn) : cheerLine(turn * 5 + pets);
  return (
    <div ref={box} className={`cheer-cat cheer-cat--${side}${seen ? " is-in" : ""}`}>
      <button
        type="button"
        className="cheer-cat__pet"
        aria-label={`Pet ${cat.name}`}
        onClick={() => {
          setPets((p) => p + 1);
          cheer("pet");
        }}
      >
        <PixelCat catKey={cat.key} mood={happy ? "happy" : "content"} name={cat.name} />
      </button>
      <p className="cheer-cat__bubble">
        <span className="cheer-cat__name">{cat.name}:</span> {line}
      </p>
    </div>
  );
}
