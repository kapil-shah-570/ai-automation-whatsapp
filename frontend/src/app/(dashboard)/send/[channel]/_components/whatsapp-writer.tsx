'use client';
import { Field } from '@/components/ui';
import { useComposeInfo, useWhatsAppPreview } from '@/components/compose/compose-api';
import { FormatEditor } from '@/components/compose/format-editor';
import { WhatsAppBubble } from '@/components/compose/previews';

interface Props { text: string; onChange: (t: string) => void }

/**
 * Write a WhatsApp message now (no template or approval), with a toolbar for WhatsApp's own formatting (bold,
 * italic, strikethrough, monospace, lists, quotes), links, one tap button and a picture. The preview shows exactly
 * what is sent: a text, a picture with caption, or a message with a real tap button.
 */
export function WhatsAppWriter({ text, onChange }: Props) {
  const info = useComposeInfo();
  const preview = useWhatsAppPreview(text);
  return (
    <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_300px]">
      <Field label="Message" hint="Bold for offers, prices and dates. Add one button (e.g. Book now) for a real tap button, or a picture to send it with your text. Each person gets their own name.">
        <FormatEditor kind="whatsapp" value={text} onChange={onChange} rows={9} maxLength={4096} signature={info.data?.signature} placeholder="Hi {{customer.firstName|there}}, …" />
      </Field>
      <WhatsAppBubble message={text.trim() ? preview.data?.message : undefined} notes={text.trim() ? preview.data?.notes : []} loading={preview.isFetching} />
    </div>
  );
}
