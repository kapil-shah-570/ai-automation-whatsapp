'use client';
import { useState } from 'react';
import { PageHeader } from '@/components/shared/page-header';
import { Tabs } from '@/components/ui';
import { RequirePermission } from '@/components/layout/require-permission';
import { AiStatusBanner } from '@/components/ai/ai-status-banner';
import { ActivityTab } from './_components/activity-tab';
import { ChatTab } from './_components/chat-tab';
import { EvaluateTab } from './_components/evaluate-tab';
import { PolicyTab } from './_components/policy-tab';

export default function AiAssistantPage() {
  const [tab, setTab] = useState('chat');
  return (
    <RequirePermission permission="ai:use">
      <PageHeader title="AI Assistant" description="Test the support agent against your knowledge base, set the auto-reply policy and review every AI decision." />
      <AiStatusBanner />
      <Tabs items={[{ key: 'chat', label: 'Test chat' }, { key: 'policy', label: 'Policy' }, { key: 'activity', label: 'Activity log' }, { key: 'evaluate', label: 'Evaluation' }]} value={tab} onChange={setTab} className="mb-6" />
      {tab === 'chat' && <ChatTab />}
      {tab === 'policy' && <PolicyTab />}
      {tab === 'activity' && <ActivityTab />}
      {tab === 'evaluate' && <EvaluateTab />}
    </RequirePermission>
  );
}
