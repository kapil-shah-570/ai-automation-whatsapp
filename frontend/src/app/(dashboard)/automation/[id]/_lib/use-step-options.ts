import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api-client';
import type { EmailAccount, Segment, SocialAccount, User, WaTemplate, Workflow } from '@/types/api';

/** Choices shown in step settings (people, templates, accounts, segments…), cached for a minute. */
export const useStepOptions = () => ({
  users: useQuery({ queryKey: ['wf-opt-users'], queryFn: () => api.list<User>('/users?limit=100'), staleTime: 60_000 }),
  templates: useQuery({ queryKey: ['wf-opt-wa-templates'], queryFn: () => api.get<WaTemplate[]>('/whatsapp/templates?usable=true'), staleTime: 60_000, retry: false }),
  social: useQuery({ queryKey: ['wf-opt-social'], queryFn: () => api.get<SocialAccount[]>('/social/accounts'), staleTime: 60_000, retry: false }),
  email: useQuery({ queryKey: ['wf-opt-email'], queryFn: () => api.get<EmailAccount[]>('/email/accounts'), staleTime: 60_000, retry: false }),
  segments: useQuery({ queryKey: ['wf-opt-segments'], queryFn: () => api.list<Segment>('/segments?limit=100'), staleTime: 60_000 }),
  workflows: useQuery({ queryKey: ['wf-opt-workflows'], queryFn: () => api.list<Workflow>('/automation/workflows?limit=100'), staleTime: 30_000 }),
  n8n: useQuery({ queryKey: ['wf-opt-n8n'], queryFn: () => api.get<{ provider: string; accountKey: string; status: string }[]>('/integrations'), staleTime: 60_000, retry: false }),
});
