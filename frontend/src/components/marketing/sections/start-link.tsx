'use client';
import type { ComponentProps, ReactNode } from 'react';
import { useSignedIn } from '@/hooks/use-signed-in';
import { ButtonLink } from './button-link';

/** "Get started" for visitors, "Open dashboard" for people already signed in. */
export function StartLink({ icon, ...p }: Omit<ComponentProps<typeof ButtonLink>, 'href' | 'children'> & { icon?: ReactNode }) {
  const signedIn = useSignedIn();
  return <ButtonLink href={signedIn ? '/dashboard' : '/register'} {...p}>{signedIn ? 'Open dashboard' : 'Get started'} {icon}</ButtonLink>;
}
