'use client';
import type { ReactNode } from 'react';

const URL_RE = /(https?:\/\/[^\s<>()"']+[^\s<>()"'.,;:!?])/g;
// WhatsApp's own formatting: *bold*, _italic_, ~strikethrough~, ```monospace``` (not inside words).
const MARKS = /(```[^`]+```|`[^`\n]+`|(?<![\w*])\*(?![\s*])[^*\n]*?[^\s*]\*(?![\w*])|(?<![\w*])\*[^\s*]\*(?![\w*])|(?<![\w_])_(?![\s_])[^_\n]*?[^\s_]_(?![\w_])|(?<![\w_])_[^\s_]_(?![\w_])|(?<![\w~])~(?![\s~])[^~\n]*?[^\s~]~(?![\w~])|(?<![\w~])~[^\s~]~(?![\w~]))/g;

const links = (s: string, key: string): ReactNode[] =>
  s.split(URL_RE).map((p, i) => (i % 2 ? <a key={`${key}-${i}`} href={p} target="_blank" rel="noreferrer" className="break-all text-[#027eb5] underline dark:text-[#53bdeb]">{p}</a> : p));

const marks = (s: string, key: string): ReactNode[] =>
  s.split(MARKS).map((p, i) => {
    const k = `${key}-${i}`;
    if (i % 2 === 0) return links(p, k);
    if (p.startsWith('```')) return <code key={k} className="font-mono text-[0.92em]">{p.slice(3, -3)}</code>;
    if (p.startsWith('`')) return <code key={k} className="rounded bg-black/5 px-1 font-mono text-[0.92em] dark:bg-white/10">{p.slice(1, -1)}</code>;
    const inner = marks(p.slice(1, -1), k);
    return p[0] === '*' ? <b key={k}>{inner}</b> : p[0] === '_' ? <i key={k}>{inner}</i> : <s key={k}>{inner}</s>;
  });

/** Text with WhatsApp formatting shown the way WhatsApp shows it: bold, italic, strikethrough, monospace, quotes and tappable links. */
export function WaText({ text }: { text: string }) {
  return (
    <>
      {text.split('\n').map((line, i, all) => {
        const quote = /^>\s?/.test(line);
        const content = marks(quote ? line.replace(/^>\s?/, '') : line, String(i));
        return (
          <span key={i}>
            {quote ? <span className="my-0.5 block border-l-4 border-black/20 pl-2 opacity-80 dark:border-white/30">{content}</span> : content}
            {i < all.length - 1 && !quote && '\n'}
          </span>
        );
      })}
    </>
  );
}
