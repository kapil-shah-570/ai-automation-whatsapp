import { CHECK_COLOR, CHECK_ICON } from './check-styles';
import type { DomainReport } from './types';

/** DNS checks of one sender domain, each with a plain-language fix. */
export function DomainChecks({ report }: { report: DomainReport }) {
  return (
    <ul className="space-y-2 text-sm">
      {report.checks.map((c) => {
        const Icon = CHECK_ICON[c.status];
        return (
          <li key={c.key} className="flex gap-2">
            <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${CHECK_COLOR[c.status]}`} aria-label={c.status} />
            <div><p><b>{c.label}</b>: {c.detail}</p>{c.fix && c.status !== 'pass' && <p className="text-xs text-muted">How to fix: {c.fix}</p>}</div>
          </li>
        );
      })}
    </ul>
  );
}
