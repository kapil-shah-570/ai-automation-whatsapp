import { cn } from '@/lib/utils';

/** A small note pinned beside the hero illustration, explaining what the AI did. */
export function Callout({ label, text, tone = 'ink', className, style }: { label: string; text: string; tone?: 'ink' | 'brand' | 'amber'; className?: string; style?: React.CSSProperties }) {
  return (
    <div aria-hidden style={style} className={cn('rounded-xl border border-default bg-surface/95 p-3 shadow-[0_20px_40px_-24px_rgb(0_0_0/0.4)] backdrop-blur', className)}>
      <p className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-muted">
        <span className={cn('h-1.5 w-1.5 rounded-full', tone === 'brand' ? 'bg-[var(--color-brand-500)]' : tone === 'amber' ? 'bg-amber-500' : 'bg-[var(--text)]')} />{label}
      </p>
      <p className="mt-1.5 text-[12px] leading-snug">{text}</p>
    </div>
  );
}
