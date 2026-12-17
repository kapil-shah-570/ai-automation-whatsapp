'use client';
import { Suspense } from 'react';
import { CustomersView } from './_components/customers-view';

export default function CustomersPage() {
  return <Suspense><CustomersView /></Suspense>;
}
