'use client';
import { useState } from 'react';
import { Button, Field, Input } from '@/components/ui';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';

export function ToTemplate({ id, onDone }: { id: string; onDone: () => void }) {
  const [name, setName] = useState('');
  const [language, setLanguage] = useState('en_US');
  const go = useMutationToast(() => api.post(`/marketing/${id}/to-whatsapp-template`, { name, language }), { success: 'Template submitted to Meta for review', invalidate: [['wa-templates']], onSuccess: onDone });
  return <div className="space-y-3"><p className="text-sm text-muted">WhatsApp marketing messages must use a Meta-approved template. This submits the approved copy as a MARKETING template, with its header, footer and buttons. The customer name becomes variable {'{{1}}'}. Buttons with a placeholder link are left out: put your real link in the brief first.</p><div className="grid gap-3 sm:grid-cols-2"><Field label="Template name"><Input value={name} onChange={(e) => setName(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_'))} /></Field><Field label="Language"><Input value={language} onChange={(e) => setLanguage(e.target.value)} /></Field></div><Button onClick={() => go.mutate(undefined)} disabled={!name} loading={go.isPending}>Submit template</Button></div>;
}
