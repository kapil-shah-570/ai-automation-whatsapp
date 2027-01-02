import Link from 'next/link';
import type { ReactNode } from 'react';
import type { Block } from './types';

const LINK = 'font-medium text-[var(--color-brand-700)] underline decoration-[var(--border)] underline-offset-4 hover:decoration-current dark:text-[var(--color-brand-300)]';
const TOKEN = /\[([^\]]+)\]\(([^)]+)\)|\*\*([^*]+)\*\*/g;

/** **bold** and [links](/path) inside a line of text. Links to other websites open in a new tab. */
function Inline({ text }: { text: string }) {
  const out: ReactNode[] = [];
  let at = 0;
  for (const m of text.matchAll(TOKEN)) {
    out.push(text.slice(at, m.index));
    const [whole, label, href, bold] = m;
    if (bold) out.push(<strong key={m.index} className="font-semibold text-default">{bold}</strong>);
    else if (href.startsWith('/') || href.startsWith('#')) out.push(<Link key={m.index} href={href} className={LINK}>{label}</Link>);
    else out.push(<a key={m.index} href={href} className={`${LINK} break-words`} {...(href.startsWith('http') ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>{label}</a>);
    at = m.index + whole.length;
  }
  out.push(text.slice(at));
  return <>{out}</>;
}

function BlockView({ block }: { block: Block }) {
  if (typeof block === 'string') return <p><Inline text={block} /></p>;
  if ('list' in block) return <ul className="list-disc space-y-2 pl-5 marker:text-[var(--color-brand-500)]">{block.list.map((t) => <li key={t}><Inline text={t} /></li>)}</ul>;
  if ('steps' in block) return <ol className="list-decimal space-y-2 pl-5 marker:font-medium marker:text-default">{block.steps.map((t) => <li key={t}><Inline text={t} /></li>)}</ol>;
  if ('sub' in block) return <h3 className="pt-3 text-lg font-semibold text-default">{block.sub}</h3>;
  if ('note' in block) return <p className="rounded-xl border border-default border-l-[3px] border-l-[var(--color-brand-500)] bg-surface px-5 py-4 text-default"><Inline text={block.note} /></p>;
  return (
    <div className="overflow-x-auto rounded-xl border border-default" tabIndex={0} role="region" aria-label="Table">
      <table className="w-full min-w-[560px] text-left text-sm">
        <thead className="bg-surface-2 text-default"><tr>{block.table.head.map((h) => <th key={h} scope="col" className="px-4 py-3 font-semibold">{h}</th>)}</tr></thead>
        <tbody>
          {block.table.rows.map((r) => <tr key={r[0]} className="border-t border-default align-top">{r.map((c, i) => <td key={i} className="px-4 py-3"><Inline text={c} /></td>)}</tr>)}
        </tbody>
      </table>
    </div>
  );
}

/** Renders the text blocks of a section, article or answer. */
export function RichText({ blocks }: { blocks: Block[] }) {
  return <div className="space-y-4 leading-relaxed text-muted">{blocks.map((b, i) => <BlockView key={i} block={b} />)}</div>;
}
