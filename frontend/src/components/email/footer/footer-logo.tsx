'use client';
import { useRef } from 'react';
import { ImagePlus } from 'lucide-react';
import { Button, Switch } from '@/components/ui';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import type { EmailFooter } from './footer-api';
import { logoToPng } from './logo-file';

/** The footer's logo: upload an own one, or use the brand logo from Settings. */
export function FooterLogo({ value: f, hasBrandLogo, set }: { value: EmailFooter; hasBrandLogo: boolean; set: (p: Partial<EmailFooter>) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const upload = useMutationToast(async (file: File) => api.post<{ logo: string }>('/email/footer/logo', { png: await logoToPng(file) }), { success: 'Logo added. Press Save footer to use it.', onSuccess: (r) => set({ logo: r.logo, showLogo: true }) });
  return (
    <div className="space-y-3 rounded-lg border border-default p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-medium">Logo</p>
          <p className="text-xs text-muted">{f.logo ? 'Your uploaded logo is used.' : hasBrandLogo ? 'Your brand logo from Settings is used.' : 'Upload a PNG or JPG. It sits on the other side of the text.'}</p>
        </div>
        <div className="flex gap-2">
          <input ref={input} type="file" aria-label="Upload logo" accept="image/png,image/jpeg,image/webp" className="sr-only" tabIndex={-1} onChange={(e) => { const file = e.target.files?.[0]; if (file) upload.mutate(file); e.target.value = ''; }} />
          <Button type="button" size="sm" variant="outline" loading={upload.isPending} onClick={() => input.current?.click()}><ImagePlus className="h-4 w-4" /> {f.logo ? 'Change logo' : 'Upload logo'}</Button>
          {f.logo && <Button type="button" size="sm" variant="ghost" onClick={() => set({ logo: '', showLogo: hasBrandLogo && f.showLogo })}>Remove</Button>}
        </div>
      </div>
      {(f.logo || hasBrandLogo) && <Switch label="Show logo" checked={f.showLogo} onChange={(showLogo) => set({ showLogo })} />}
    </div>
  );
}
