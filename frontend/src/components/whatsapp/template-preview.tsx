import type { WaTemplate } from '@/types/api';
export const TemplatePreview = ({ t }: { t: WaTemplate }) => {
  const get = (type: string) => t.components.find((c) => c.type === type);
  return (
    <div className="max-w-sm rounded-lg rounded-tl-none bg-[#dcf8c6] p-3 text-sm text-gray-900 shadow-sm dark:bg-[#005c4b] dark:text-gray-100">
      {get('HEADER')?.text && <p className="mb-1 font-semibold">{get('HEADER')!.text}</p>}
      <p className="whitespace-pre-wrap">{get('BODY')?.text}</p>
      {get('FOOTER')?.text && <p className="mt-1 text-xs opacity-70">{get('FOOTER')!.text}</p>}
      {get('BUTTONS')?.buttons?.map((b) => <p key={b.text} className="mt-2 border-t border-black/10 pt-1 text-center text-brand-700 dark:text-brand-200">{b.text}</p>)}
    </div>
  );
};
