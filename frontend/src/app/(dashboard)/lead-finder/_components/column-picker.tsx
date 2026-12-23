import { COLUMNS, DEFAULT_COLUMNS } from '../_lib/types';

/** Tick which columns appear in the table and in downloads. */
export function ColumnPicker({ visible, setVisible, hideSearch }: { visible: string[]; setVisible: (cols: string[]) => void; hideSearch: boolean }) {
  return (
    <div className="w-56">
      <p className="px-2 pb-1 text-xs text-muted">Shown in the table and in downloads</p>
      {COLUMNS.filter((c) => (hideSearch ? c.key !== 'search' : true)).map((c) => (
        <label key={c.key} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-surface-2">
          <input type="checkbox" className="h-4 w-4 accent-brand-600" disabled={c.key === 'name'} checked={visible.includes(c.key)}
            onChange={() => setVisible(visible.includes(c.key) ? visible.filter((k) => k !== c.key) : [...visible, c.key])} />
          {c.label}
        </label>
      ))}
      <button type="button" className="mt-1 px-2 text-xs text-brand-600 hover:underline" onClick={() => setVisible(DEFAULT_COLUMNS)}>Reset to default</button>
    </div>
  );
}
