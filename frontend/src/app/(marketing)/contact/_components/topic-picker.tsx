import type { UseFormRegisterReturn } from 'react-hook-form';
import { cn } from '@/lib/utils';
import { CONTACT_TOPICS } from '../_lib/contact-schema';

/** "What is this about?" as clickable chips (real radio buttons underneath). */
export function TopicPicker({ value, field }: { value?: string; field: UseFormRegisterReturn<'topic'> }) {
  return (
    <fieldset>
      <legend className="mb-3 text-sm font-medium">What is this about?</legend>
      <div className="flex flex-wrap gap-2">
        {CONTACT_TOPICS.map((t) => (
          <label key={t.value} className={cn('cursor-pointer rounded-full border px-4 py-2 text-sm transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[var(--color-brand-500)]', value === t.value ? 'border-[var(--text)] bg-ink text-paper' : 'border-default text-muted hover:border-[var(--text)] hover:text-default')}>
            <input type="radio" value={t.value} className="sr-only" {...field} />{t.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
