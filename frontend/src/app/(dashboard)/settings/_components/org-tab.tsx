'use client';
import { useForm } from 'react-hook-form';
import { Button, Card, CardBody, CardHeader, Field, Input, PageLoader, Select } from '@/components/ui';
import { useBrowserTimezone } from '@/hooks/use-browser-timezone';
import { useOrg, useSaveOrg } from '../_lib/utils';

export function OrgTab() {
  const org = useOrg();
  const save = useSaveOrg();
  const { register, handleSubmit } = useForm({ values: org.data ? { name: org.data.name, timezone: org.data.settings.timezone, defaultCountry: org.data.settings.defaultCountry, defaultLanguage: org.data.settings.defaultLanguage } : undefined });
  const browserTz = useBrowserTimezone();
  if (!org.data) return <PageLoader />;
  const current = org.data.settings.timezone;
  const zones = Array.from(new Set([current, ...(browserTz ? [browserTz] : []), ...Intl.supportedValuesOf('timeZone')]));
  return (
    <Card className="max-w-2xl">
      <CardHeader title="Organization" />
      <CardBody>
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={handleSubmit((v) => save.mutate({ name: v.name, settings: { timezone: v.timezone, defaultCountry: v.defaultCountry.toUpperCase(), defaultLanguage: v.defaultLanguage } }))}>
          <Field label="Name" className="sm:col-span-2"><Input {...register('name')} /></Field>
          <Field label="Time zone" hint={browserTz ? `This computer: ${browserTz}. Quiet hours and schedules use this time zone.` : 'Quiet hours and schedules use this time zone.'}><Select {...register('timezone')}>{zones.map((z) => <option key={z} value={z}>{z.replace(/_/g, ' ')}</option>)}</Select></Field>
          <Field label="Default country" hint="ISO code used to normalize phone numbers"><Input maxLength={2} {...register('defaultCountry')} /></Field>
          <Field label="Default language"><Input {...register('defaultLanguage')} /></Field>
          <div className="sm:col-span-2"><Button type="submit" loading={save.isPending}>Save</Button></div>
        </form>
      </CardBody>
    </Card>
  );
}
