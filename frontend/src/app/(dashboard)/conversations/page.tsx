'use client';
import { Suspense } from 'react';
import { InboxView } from './_components/inbox-view';

export default function ConversationsPage() {
  return <Suspense><InboxView /></Suspense>;
}
