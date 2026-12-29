'use client';
import { Suspense } from 'react';
import { ContactsHome } from './_components/contacts-home';

export default function CustomersPage() {
  return <Suspense><ContactsHome /></Suspense>;
}
