'use client';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useQuery } from '@tanstack/react-query';
import { Button, Field, Input, Select, Textarea } from '@/components/ui';
import { api } from '@/lib/api-client';
import { LEAD_STATUSES } from '@/constants/crm';
import { titleCase } from '@/lib/utils';
import type { Customer, CustomField, User } from '@/types/api';

const schema = z.object({
  fullName: z.string().trim().min(1, 'Name is required'),
  phone: z.string().trim().optional(),
  email: z.union([z.literal(''), z.email('Invalid email')]).optional(),
  companyName: z.string().optional(),
  country: z.union([z.literal(''), z.string().length(2, 'Use a 2-letter code')]).optional(),
  category: z.string().optional(),
  tags: z.string().optional(),
  source: z.string().optional(),
  leadStatus: z.enum(LEAD_STATUSES),
  assignedTo: z.string().optional(),
  preferredLanguage: z.string().optional(),
  city: z.string().optional(),
  notes: z.string().optional(),
  custom: z.record(z.string(), z.string()).optional(),
}).refine((d) => d.phone || d.email, { message: 'Provide a phone number or email', path: ['phone'] });
type Form = z.infer<typeof schema>;

export const toCustomerPayload = (v: Form) => ({
  fullName: v.fullName, phone: v.phone ?? '', email: v.email ?? '', companyName: v.companyName, country: (v.country ?? '').toUpperCase(),
  category: v.category, source: v.source, leadStatus: v.leadStatus, assignedTo: v.assignedTo || null, preferredLanguage: v.preferredLanguage, notes: v.notes,
  tags: (v.tags ?? '').split(',').map((t) => t.trim()).filter(Boolean),
  address: { city: v.city ?? '' },
  customFields: Object.fromEntries(Object.entries(v.custom ?? {}).map(([k, x]) => [k, x === '' ? null : x])),
});

export const CustomerForm = ({ initial, onSubmit, submitting, submitLabel = 'Save' }: { initial?: Partial<Customer>; onSubmit: (payload: ReturnType<typeof toCustomerPayload>) => void; submitting?: boolean; submitLabel?: string }) => {
  const users = useQuery({ queryKey: ['users', 'all'], queryFn: () => api.get<User[]>('/users?limit=200') });
  const fields = useQuery({ queryKey: ['custom-fields'], queryFn: () => api.get<CustomField[]>('/custom-fields') });
  const { register, handleSubmit, formState: { errors } } = useForm<Form>({
    resolver: zodResolver(schema),
    defaultValues: {
      fullName: initial?.fullName ?? '', phone: initial?.phone ?? '', email: initial?.email ?? '', companyName: initial?.companyName ?? '',
      country: initial?.country ?? '', category: initial?.category ?? '', tags: initial?.tags?.join(', ') ?? '', source: initial?.source ?? 'manual',
      leadStatus: initial?.leadStatus ?? 'new', assignedTo: initial?.assignedTo?._id ?? '', preferredLanguage: initial?.preferredLanguage ?? 'en',
      city: initial?.address?.city ?? '', notes: initial?.notes ?? '',
      custom: Object.fromEntries(Object.entries(initial?.customFields ?? {}).map(([k, v]) => [k, String(v)])),
    },
  });
  return (
    <form id="customer-form" onSubmit={handleSubmit((v) => onSubmit(toCustomerPayload(v)))} className="grid gap-4 sm:grid-cols-2" noValidate>
      <Field label="Full name" required error={errors.fullName?.message} className="sm:col-span-2"><Input {...register('fullName')} /></Field>
      <Field label="Phone" hint="Include country code, e.g. +977…" error={errors.phone?.message}><Input type="tel" {...register('phone')} /></Field>
      <Field label="Email" error={errors.email?.message}><Input type="email" {...register('email')} /></Field>
      <Field label="Company"><Input {...register('companyName')} /></Field>
      <Field label="Country (ISO-2)" error={errors.country?.message}><Input maxLength={2} {...register('country')} /></Field>
      <Field label="City"><Input {...register('city')} /></Field>
      <Field label="Category"><Input {...register('category')} /></Field>
      <Field label="Lead status"><Select {...register('leadStatus')}>{LEAD_STATUSES.map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}</Select></Field>
      <Field label="Assigned to"><Select {...register('assignedTo')}><option value="">Unassigned</option>{users.data?.map((u) => <option key={u.id} value={u.id}>{u.fullName}</option>)}</Select></Field>
      <Field label="Tags" hint="Comma-separated"><Input {...register('tags')} /></Field>
      <Field label="Source"><Input {...register('source')} /></Field>
      <Field label="Preferred language"><Input {...register('preferredLanguage')} /></Field>
      {fields.data?.map((f) => (
        <Field key={f.key} label={f.label}>
          {f.type === 'select' ? <Select {...register(`custom.${f.key}`)}><option value="">—</option>{f.options.map((o) => <option key={o}>{o}</option>)}</Select>
            : <Input type={f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : 'text'} {...register(`custom.${f.key}`)} />}
        </Field>
      ))}
      <Field label="Notes" className="sm:col-span-2"><Textarea rows={3} {...register('notes')} /></Field>
      <div className="sm:col-span-2"><Button type="submit" loading={submitting}>{submitLabel}</Button></div>
    </form>
  );
};
