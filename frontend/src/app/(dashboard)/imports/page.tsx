'use client';
import { Suspense } from 'react';
import { ImportsView } from './_components/imports-view';

export default function ImportsPage() {
  return <Suspense><ImportsView /></Suspense>;
}
