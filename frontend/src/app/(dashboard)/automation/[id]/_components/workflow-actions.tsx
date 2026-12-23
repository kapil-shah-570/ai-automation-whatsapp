import { Archive, Copy, Pause, Play, Rocket, Save, Trash2, Undo2, Zap } from 'lucide-react';
import { Button } from '@/components/ui';
import type { Workflow } from '@/types/api';

export type WorkflowAction = 'activate' | 'pause' | 'archive' | 'restore';

/** Save, publish, activate / pause, run now, duplicate, archive / restore / delete. */
export function WorkflowActions({ wf, dirty, saving, acting, onSave, onPublish, onAction, onRunNow, onDuplicate, onConfirm }: {
  wf: Workflow; dirty: boolean; saving: boolean; acting: boolean; onSave: () => void; onPublish: () => void; onAction: (a: WorkflowAction) => void;
  onRunNow: () => void; onDuplicate: () => void; onConfirm: (c: 'archive' | 'delete') => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {wf.status !== 'archived' && <Button variant="outline" onClick={onSave} loading={saving} disabled={!dirty}><Save className="h-4 w-4" /> Save draft</Button>}
      {wf.status !== 'archived' && <Button onClick={onPublish}><Rocket className="h-4 w-4" /> Publish</Button>}
      {wf.publishedVersion > 0 && wf.status !== 'active' && wf.status !== 'archived' && <Button variant="outline" onClick={() => onAction('activate')} loading={acting}><Play className="h-4 w-4" /> Activate</Button>}
      {wf.status === 'active' && <Button variant="outline" onClick={() => onAction('pause')} loading={acting}><Pause className="h-4 w-4" /> Pause</Button>}
      {wf.publishedVersion > 0 && wf.status !== 'archived' && <Button variant="outline" onClick={onRunNow}><Zap className="h-4 w-4" /> Run now</Button>}
      <Button variant="ghost" onClick={onDuplicate} aria-label="Duplicate"><Copy className="h-4 w-4" /></Button>
      {wf.status === 'archived'
        ? <><Button variant="outline" onClick={() => onAction('restore')}><Undo2 className="h-4 w-4" /> Restore</Button><Button variant="danger" onClick={() => onConfirm('delete')}><Trash2 className="h-4 w-4" /> Delete</Button></>
        : <Button variant="ghost" onClick={() => onConfirm('archive')} aria-label="Archive"><Archive className="h-4 w-4" /></Button>}
    </div>
  );
}
