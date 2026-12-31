'use client';
import { useState } from 'react';
import { MessagesSquare, Users } from 'lucide-react';
import { Button } from '@/components/ui';
import { MessageList } from './message-list';
import { PeopleList } from './people-list';

/** Message history two ways: one line per person (who needs a reply, who answered) or every single message. channel fixes it to WhatsApp or email. */
export function MessageLog({ channel, initial }: { channel?: 'whatsapp' | 'email'; initial?: Record<string, unknown> }) {
  // A link to a status or one send means its messages.
  const [view, setView] = useState<'people' | 'messages'>(initial?.status || initial?.campaignId ? 'messages' : 'people');
  return (
    <>
      <div className="mb-4 flex gap-2" role="group" aria-label="Show">
        <Button size="sm" variant={view === 'people' ? 'primary' : 'outline'} aria-pressed={view === 'people'} onClick={() => setView('people')}><Users className="h-4 w-4" /> By person</Button>
        <Button size="sm" variant={view === 'messages' ? 'primary' : 'outline'} aria-pressed={view === 'messages'} onClick={() => setView('messages')}><MessagesSquare className="h-4 w-4" /> Every message</Button>
      </div>
      {view === 'people' ? <PeopleList channel={channel} initial={initial} /> : <MessageList channel={channel} initial={initial} />}
    </>
  );
}
