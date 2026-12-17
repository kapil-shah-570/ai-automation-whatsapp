'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Button, NotConfiguredBanner } from '@/components/ui';
import { api } from '@/lib/api-client';

/** Shows a setup prompt when no OpenAI integration (or platform key) is available. */
export const AiStatusBanner = () => {
  const q = useQuery({ queryKey: ['ai-status'], queryFn: () => api.get<{ configured: boolean; source?: string; chatModel?: string }>('/ai/status') });
  if (!q.data || q.data.configured) return null;
  return (
    <div className="mb-6"><NotConfiguredBanner title="AI is not configured" action={<Link href="/integrations"><Button size="sm">Connect OpenAI</Button></Link>}>
      Connect an OpenAI API key to enable knowledge-base search, AI replies and content generation. Until then, nothing is generated.
    </NotConfiguredBanner></div>
  );
};
