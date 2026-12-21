// Tiny, safe markdown renderer for Genie replies: **bold**, *italic*, `code`, bullet and numbered
// lists, headings (rendered as bold lines), paragraphs and line breaks. Builds React elements
// directly, so model output is never injected as HTML.

import type { ReactNode } from "react";

const INLINE = /(\*\*[^*]+\*\*|__[^_]+__|`[^`]+`|\*[^*\s][^*]*\*)/g;

function inline(text: string, keyBase: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  let i = 0;
  for (const m of text.matchAll(INLINE)) {
    const idx = m.index ?? 0;
    if (idx > last) out.push(text.slice(last, idx));
    const tok = m[0];
    const k = `${keyBase}-${i++}`;
    if (tok.startsWith("**") || tok.startsWith("__")) out.push(<strong key={k}>{tok.slice(2, -2)}</strong>);
    else if (tok.startsWith("`")) out.push(<code key={k}>{tok.slice(1, -1)}</code>);
    else out.push(<em key={k}>{tok.slice(1, -1)}</em>);
    last = idx + tok.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

type Block =
  | { type: "p"; lines: string[] }
  | { type: "ul"; items: string[] }
  | { type: "ol"; items: string[] }
  | { type: "h"; text: string };

const BULLET = /^\s*[-*•]\s+(.*)$/;
const NUMBERED = /^\s*\d+[.)]\s+(.*)$/;
const HEADING = /^\s*#{1,6}\s+(.*)$/;

function toBlocks(src: string): Block[] {
  const blocks: Block[] = [];
  const push = (b: Block) => blocks.push(b);
  for (const line of src.replace(/\r\n/g, "\n").split("\n")) {
    const prev = blocks[blocks.length - 1];
    if (!line.trim()) {
      if (prev && prev.type === "p") push({ type: "p", lines: [] });
      continue;
    }
    let m: RegExpExecArray | null;
    if ((m = BULLET.exec(line))) {
      if (prev?.type === "ul") prev.items.push(m[1]);
      else push({ type: "ul", items: [m[1]] });
    } else if ((m = NUMBERED.exec(line))) {
      if (prev?.type === "ol") prev.items.push(m[1]);
      else push({ type: "ol", items: [m[1]] });
    } else if ((m = HEADING.exec(line))) {
      push({ type: "h", text: m[1] });
    } else if (prev?.type === "p") {
      prev.lines.push(line);
    } else {
      push({ type: "p", lines: [line] });
    }
  }
  return blocks.filter((b) => b.type !== "p" || b.lines.length > 0);
}

export function Markdown({ text }: { text: string }) {
  const blocks = toBlocks(text);
  return (
    <>
      {blocks.map((b, bi) => {
        const k = `b${bi}`;
        switch (b.type) {
          case "h":
            return <p key={k} className="md-h"><strong>{inline(b.text, k)}</strong></p>;
          case "ul":
            return <ul key={k}>{b.items.map((it, i) => <li key={i}>{inline(it, `${k}-${i}`)}</li>)}</ul>;
          case "ol":
            return <ol key={k}>{b.items.map((it, i) => <li key={i}>{inline(it, `${k}-${i}`)}</li>)}</ol>;
          default:
            return (
              <p key={k}>
                {b.lines.map((ln, i) => (
                  <span key={i}>
                    {i > 0 && <br />}
                    {inline(ln, `${k}-${i}`)}
                  </span>
                ))}
              </p>
            );
        }
      })}
    </>
  );
}

/** Plain text for speech synthesis: drops markdown punctuation and emoji-only noise. */
export function plainText(md: string): string {
  return md
    .replace(/[*_`#>]/g, "")
    .replace(/^\s*[-•]\s+/gm, "")
    .replace(/₹\s?([\d,]+)/g, "$1 rupees")
    .replace(/\s+/g, " ")
    .trim();
}
