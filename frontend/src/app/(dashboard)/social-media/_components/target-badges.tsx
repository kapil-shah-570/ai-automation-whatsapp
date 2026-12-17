'use client';
import { Badge } from '@/components/ui';
import { PLATFORM_LABEL } from '@/components/social/composer';
import type { SocialPost } from '@/types/api';

export const TargetBadges = ({ p }: { p: SocialPost }) => <div className="flex flex-wrap gap-1">{p.targets.map((t) => <Badge key={t._id} tone={t.status === 'published' ? 'green' : t.status === 'failed' ? 'red' : 'gray'}>{PLATFORM_LABEL[t.provider]}</Badge>)}</div>;
