import { UserPlus } from 'lucide-react';
import { Button, Modal } from '@/components/ui';
import { formatNumber, titleCase } from '@/lib/utils';

/** Confirms adding every filtered row to contacts. */
export function AddToContactsModal({ open, onClose, total, tag, activeFilters, loading, onConfirm }: { open: boolean; onClose: () => void; total: number; tag: string; activeFilters: readonly string[]; loading: boolean; onConfirm: () => void }) {
  return (
    <Modal open={open} onClose={onClose} title={`Add ${formatNumber(total)} businesses to contacts?`}
      description="Everything matching the current filters is added. Businesses already in your contacts are linked, not duplicated, and rows without a phone or email are skipped.">
      <div className="space-y-3 text-sm">
        {activeFilters.length > 0 && <p className="text-muted">Filters in use: {activeFilters.map((k) => titleCase(k)).join(', ')}</p>}
        <p className="text-muted">{tag ? `They will be tagged “lead-finder” and “${tag}”.` : 'They will be tagged “lead-finder”.'}</p>
        {total > 5000 && <p className="rounded-lg bg-amber-50 p-2 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">Up to 5,000 are added per click. Click again to add the rest.</p>}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button loading={loading} onClick={onConfirm}><UserPlus className="h-4 w-4" /> Add to contacts</Button>
        </div>
      </div>
    </Modal>
  );
}
