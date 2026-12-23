'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Send } from 'lucide-react';
import { Button, Select } from '@/components/ui';
import type { Campaign } from '@/types/api';

const GROUPS = [
  { key: 'all', label: 'Everyone it went to' },
  { key: 'read', label: 'People who read it' },
  { key: 'not_read', label: 'People who have not read it' },
  { key: 'delivered', label: 'People it reached' },
  { key: 'failed', label: 'People it could not reach' },
];

/** Send another message (WhatsApp or email) to the people this send reached, or did not. */
export function FollowUpMenu({ c }: { c: Campaign }) {
  const [group, setGroup] = useState('all');
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select className="w-56" aria-label="Who to send to" value={group} onChange={(e) => setGroup(e.target.value)}>
        {GROUPS.filter((g) => c.channel === 'whatsapp' || g.key !== 'read' && g.key !== 'not_read').map((g) => <option key={g.key} value={g.key}>{g.label}</option>)}
      </Select>
      <Link href={`/send/${c.channel}?campaign=${c._id}&group=${group}`}><Button variant="outline"><Send className="h-4 w-4" /> Send another message</Button></Link>
      {c.channel === 'whatsapp' && <Link href={`/send/email?campaign=${c._id}&group=${group}`} className="text-xs text-brand-600 underline">or an email</Link>}
    </div>
  );
}
