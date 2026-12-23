import { Button, Modal } from '@/components/ui';
import { STEP_GROUPS, STEP_LABELS } from '@/components/automation/workflow-meta';

/** Pick the kind of step to add, grouped by what it does. */
export function AddStepModal({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (type: string) => void }) {
  return (
    <Modal open={open} onClose={onClose} title="Add a step" size="lg">
      <div className="space-y-4">
        {STEP_GROUPS.map((g) => (
          <div key={g.label}>
            <p className="mb-2 text-xs font-semibold uppercase text-muted">{g.label}</p>
            <div className="grid gap-2 sm:grid-cols-2">{g.types.map((t) => <Button key={t} variant="outline" className="justify-start" onClick={() => onPick(t)}>{STEP_LABELS[t]}</Button>)}</div>
          </div>
        ))}
      </div>
    </Modal>
  );
}
