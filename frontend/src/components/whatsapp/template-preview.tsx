import { ExternalLink, Reply } from 'lucide-react';
import { WaText } from '@/components/compose/wa-text';
import type { WaTemplate } from '@/types/api';

/** A template the way the customer sees it in WhatsApp: header, formatted body, footer and buttons. */
export const TemplatePreview = ({ t }: { t: Pick<WaTemplate, 'components'> }) => {
  const get = (type: string) => t.components.find((c) => c.type === type);
  const buttons = get('BUTTONS')?.buttons ?? [];
  return (
    <div className="max-w-sm overflow-hidden rounded-lg rounded-tl-none bg-white text-sm text-[#111b21] shadow-sm dark:bg-[#202c33] dark:text-[#e9edef]">
      <div className="space-y-1 px-3 py-2">
        {get('HEADER')?.text && <p className="font-semibold">{get('HEADER')!.text}</p>}
        <p className="whitespace-pre-wrap break-words"><WaText text={get('BODY')?.text ?? ''} /></p>
        {get('FOOTER')?.text && <p className="text-xs text-[#667781] dark:text-[#8696a0]">{get('FOOTER')!.text}</p>}
      </div>
      {buttons.map((b, i) => (
        <p key={`${b.text}-${i}`} title={b.url} className="flex items-center justify-center gap-1.5 border-t border-black/10 py-2 font-medium text-[#027eb5] dark:border-white/10 dark:text-[#53bdeb]">
          {b.type === 'URL' ? <ExternalLink className="h-3.5 w-3.5" /> : <Reply className="h-3.5 w-3.5" />}{b.text}
        </p>
      ))}
    </div>
  );
};
