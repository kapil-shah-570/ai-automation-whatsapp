import { Download, UserPlus } from 'lucide-react';
import { Button, Input } from '@/components/ui';
import { formatNumber } from '@/lib/utils';
import { DownloadMenu, type DownloadChoice } from './download-menu';
import { Popover } from './popover';
import { StepHeading } from './step-heading';

/** Step 3: add the rows shown to contacts, or download them. */
export function ResultsActions({ scopeText, selectedCount, total, running, columnCount, tag, setTag, adding, onAdd, onClearSelection, onDownload }: {
  scopeText: string; selectedCount: number; total: number; running: boolean; columnCount: number; tag: string; setTag: (t: string) => void;
  adding: boolean; onAdd: () => void; onClearSelection: () => void; onDownload: (c: DownloadChoice) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-default px-4 py-3">
      <StepHeading n={3} title="Use them" />
      <span className="text-sm text-muted">{scopeText}</span>
      {selectedCount > 0 && <Button size="sm" variant="ghost" onClick={onClearSelection}>Clear selection</Button>}
      <div className="ml-auto flex flex-wrap items-center gap-2">
        <Input className="h-9 w-36" placeholder="Tag (optional)" value={tag} onChange={(e) => setTag(e.target.value)} aria-label="Tag for added contacts" />
        <Button size="sm" disabled={running || (!selectedCount && !total)} loading={adding} onClick={onAdd}>
          <UserPlus className="h-4 w-4" /> Add {selectedCount ? selectedCount : formatNumber(total)} to contacts
        </Button>
        <Popover align="right" label={<><Download className="h-4 w-4" /> Download</>}>
          {(close) => <DownloadMenu scopeText={scopeText} columnCount={columnCount} total={total} onDownload={onDownload} close={close} />}
        </Popover>
      </div>
    </div>
  );
}
