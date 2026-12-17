'use client';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { UploadCloud } from 'lucide-react';
import { Card, CardBody } from '@/components/ui';
import { errorMessage, uploadWithProgress } from '@/lib/api-client';
import { toast } from '@/stores/toast-store';
import type { CustomerImport } from '@/types/api';

export function UploadStep({ onUploaded }: { onUploaded: (i: CustomerImport) => void }) {
  const [progress, setProgress] = useState<number | null>(null);
  const [drag, setDrag] = useState(false);
  const qc = useQueryClient();
  const upload = async (file?: File) => {
    if (!file) return;
    if (!/\.(csv|xlsx)$/i.test(file.name)) return toast.error('Unsupported file', 'Upload a .csv or .xlsx file');
    const form = new FormData();
    form.append('file', file);
    setProgress(0);
    try {
      const imp = await uploadWithProgress<CustomerImport>('/imports/upload', form, setProgress);
      qc.invalidateQueries({ queryKey: ['imports'] });
      onUploaded(imp);
    } catch (e) {
      toast.error('Upload failed', errorMessage(e));
    } finally {
      setProgress(null);
    }
  };
  return (
    <Card>
      <CardBody>
        <label
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); upload(e.dataTransfer.files[0]); }}
          className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-6 py-12 text-center transition ${drag ? 'border-brand-500 bg-brand-50/50 dark:bg-brand-900/10' : 'border-default hover:bg-surface-2'}`}
        >
          <UploadCloud className="h-8 w-8 text-muted" />
          <p className="font-medium">Drop a spreadsheet here or click to browse</p>
          <p className="text-sm text-muted">.xlsx or .csv · first row must contain column headers · first worksheet is used</p>
          <input type="file" accept=".csv,.xlsx" className="sr-only" onChange={(e) => upload(e.target.files?.[0])} disabled={progress !== null} />
          {progress !== null && (
            <div className="mt-3 w-64" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}>
              <div className="h-2 overflow-hidden rounded-full bg-surface-2"><div className="h-full bg-brand-600 transition-all" style={{ width: `${progress}%` }} /></div>
              <p className="mt-1 text-xs text-muted">{progress < 100 ? `Uploading ${progress}%` : 'Analyzing file…'}</p>
            </div>
          )}
        </label>
      </CardBody>
    </Card>
  );
}
