'use client';
import { Button, Input } from '@/components/ui';
import { toast } from '@/stores/toast-store';

/** The invitation link to share by hand, shown when the email could not be sent. */
export function InviteLink({ link }: { link: string }) {
  return (
    <div className="space-y-2 text-sm">
      <p>The invitation is ready, but the email could not be sent. Send this link to the person yourself. It works once:</p>
      <Input readOnly value={link} onFocus={(e) => e.target.select()} />
      <Button size="sm" onClick={() => { void navigator.clipboard.writeText(link); toast.success('Link copied'); }}>Copy link</Button>
    </div>
  );
}
