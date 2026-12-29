'use client';
import Link from 'next/link';
import { useState } from 'react';
import { FileSpreadsheet, Upload, UserPlus, Users, type LucideIcon } from 'lucide-react';
import { PageHeader } from '@/components/shared/page-header';
import { SearchInput } from '@/components/shared/search-input';
import { Button, StatusBadge } from '@/components/ui';
import { usePermission } from '@/lib/permissions';
import { formatDateTime, formatNumber } from '@/lib/utils';
import type { ContactFiles } from '@/types/api';

/** The Contacts start page: each imported Excel file by name. Opening one shows only its contacts. */
export function ContactFilesView({ data }: { data: ContactFiles }) {
  const can = usePermission();
  const [search, setSearch] = useState('');
  const files = data.files.filter((f) => f.fileName.toLowerCase().includes(search.trim().toLowerCase()));
  return (
    <>
      <PageHeader title="Contacts" description="Choose an Excel or CSV file to see only the contacts inside it." actions={<>
        {can('imports:manage') && <Link href="/imports"><Button><Upload className="h-4 w-4" /> Import Excel</Button></Link>}
      </>} />
      <div className="grid gap-3 sm:grid-cols-2">
        <FileCard href="/customers?file=all" icon={Users} name="All contacts" count={data.total} note="Everyone together" />
        {data.withoutFile > 0 && <FileCard href="/customers?file=none" icon={UserPlus} name="Added without a file" count={data.withoutFile} note="By hand, WhatsApp, email or lead finder" />}
      </div>
      <div className="mt-8 mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Excel and CSV files ({formatNumber(data.files.length)})</h2>
        {data.files.length > 6 && <SearchInput value={search} onChange={setSearch} placeholder="Search file name" />}
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {files.map((f) => <FileCard key={f._id} href={`/customers?file=${f._id}`} icon={FileSpreadsheet} name={f.fileName} count={f.contacts} note={formatDateTime(f.createdAt)} status={f.status === 'completed' ? undefined : f.status} />)}
      </div>
      {!files.length && <p className="text-sm text-muted">No file has this name.</p>}
    </>
  );
}

function FileCard({ href, icon: Icon, name, count, note, status }: { href: string; icon: LucideIcon; name: string; count: number; note: string; status?: string }) {
  return (
    <Link href={href} className="flex items-center gap-3 rounded-xl border border-default bg-surface p-4 transition-colors hover:border-brand-500">
      <Icon className="h-8 w-8 shrink-0 text-brand-600" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium" title={name}>{name}</span>
        <span className="block text-sm">{formatNumber(count)} {count === 1 ? 'contact' : 'contacts'}</span>
        <span className="block text-xs text-muted">{note}</span>
      </span>
      {status && <StatusBadge status={status} />}
    </Link>
  );
}
