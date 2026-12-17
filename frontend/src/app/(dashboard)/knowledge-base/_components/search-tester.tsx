'use client';
import { useState } from 'react';
import { Search } from 'lucide-react';
import { Badge, Button, Card, CardBody, CardHeader, Input } from '@/components/ui';
import { useMutationToast } from '@/hooks/use-mutation-toast';
import { api } from '@/lib/api-client';

export function SearchTester() {
  const [query, setQuery] = useState('');
  const search = useMutationToast((q: string) => api.post<{ title: string; text: string; score: number; chunkId: string }[]>('/knowledge-base/search', { query: q }));
  return (
    <Card>
      <CardHeader title="Test retrieval" description="See which passages the AI would use for a question (semantic search)." />
      <CardBody>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (query.trim().length > 1) search.mutate(query); }}>
          <Input placeholder="e.g. What is your return policy?" value={query} onChange={(e) => setQuery(e.target.value)} />
          <Button type="submit" loading={search.isPending}><Search className="h-4 w-4" /> Search</Button>
        </form>
        {search.data && <ul className="mt-4 space-y-2">{search.data.length ? search.data.map((r) => <li key={r.chunkId} className="rounded border border-default p-3 text-sm"><div className="mb-1 flex items-center gap-2"><b>{r.title}</b><Badge tone={r.score > 0.5 ? 'green' : r.score > 0.3 ? 'yellow' : 'gray'}>similarity {r.score.toFixed(2)}</Badge></div><p className="line-clamp-4 whitespace-pre-wrap text-muted">{r.text}</p></li>) : <li className="text-sm text-muted">No matching passages.</li>}</ul>}
      </CardBody>
    </Card>
  );
}
