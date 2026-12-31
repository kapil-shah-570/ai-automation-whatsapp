'use client';
import { useState } from 'react';
import { EmailPreview } from '@/components/compose/previews';
import { Button, Card, CardBody, CardHeader, ErrorState, PageLoader, Switch } from '@/components/ui';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';
import { usePermission } from '@/lib/permissions';
import { useFooter, useFooterPreview, type EmailFooter, type FooterInfo } from './footer-api';
import { FooterDetails } from './footer-details';
import { FooterLook } from './footer-look';

const SAMPLE = '<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#222222;max-width:600px"><p style="margin:0 0 16px">Hi {{customer.firstName|there}},</p><p style="margin:0 0 16px">Thank you for your message. This is a sample email, so you can see your footer below.</p><p style="margin:0">Best regards</p></div>';

/** Design one footer; every email to customers gets it when it is sent. */
export function FooterTab() {
  const q = useFooter();
  const can = usePermission();
  const [edits, setEdits] = useState<EmailFooter | null>(null);
  const save = useMutationToast((f: EmailFooter) => api.put<FooterInfo>('/email/footer', f), { success: (r) => (r.footer.enabled ? 'Footer saved. It is added to your emails from now on.' : 'Footer saved, but it is off.'), invalidate: [['email-footer']], onSuccess: () => setEdits(null) });
  // A first design starts switched on, so pressing Save is enough.
  const f = edits ?? (q.data ? { ...q.data.footer, enabled: q.data.saved ? q.data.footer.enabled : true } : null);
  const preview = useFooterPreview({ html: SAMPLE }, 'service', { draft: f ?? undefined, enabled: !!f });
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (!f || !q.data) return <PageLoader />;
  const set = (p: Partial<EmailFooter>) => setEdits({ ...f, ...p });
  const editable = can('email:manage');
  return (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader title="Email footer" description="Design it once. It is added to the end of every email you send to customers." />
        <CardBody>
          {!editable && <p className="mb-4 text-sm text-muted">Only an admin can change the footer.</p>}
          <fieldset disabled={!editable} className="space-y-6">
            <Switch label="Add this footer to my emails" checked={f.enabled} disabled={!editable} onChange={(enabled) => set({ enabled })} />
            <Switch label="Also on replies" description="Inbox replies and AI replies inside an email conversation." checked={f.onReplies} disabled={!editable || !f.enabled} onChange={(onReplies) => set({ onReplies })} />
            <FooterLook value={f} brand={q.data.brand} set={set} />
            <FooterDetails value={f} set={set} />
            {editable && <Button type="button" loading={save.isPending} disabled={q.data.saved && !edits} onClick={() => save.mutate(f)}>Save footer</Button>}
          </fieldset>
        </CardBody>
      </Card>
      <div className="space-y-2 lg:sticky lg:top-4">
        <EmailPreview html={preview.data?.html ?? SAMPLE} text={preview.data?.text ?? ''} loading={preview.isFetching} />
        <p className="text-xs text-muted">Marketing emails also get an Unsubscribe link in the footer.</p>
      </div>
    </div>
  );
}
