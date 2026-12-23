'use client';
import { Suspense } from 'react';
import { HistoryView } from './_components/history-view';

/** Message history: every WhatsApp and email message, sent and received. */
export default function HistoryPage() {
  return <Suspense><HistoryView /></Suspense>;
}
