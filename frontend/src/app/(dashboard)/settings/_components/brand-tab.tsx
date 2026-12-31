'use client';
import { Controller, useForm } from 'react-hook-form';
import { Button, Card, CardBody, CardHeader, ColorField, Field, Input, Textarea, PageLoader } from '@/components/ui';
import { useOrg, useSaveOrg } from '../_lib/utils';

export function BrandTab() {
  const org = useOrg();
  const save = useSaveOrg();
  const { register, handleSubmit, control } = useForm({ values: org.data?.settings.brand });
  if (!org.data) return <PageLoader />;
  return (
    <Card className="max-w-3xl">
      <CardHeader title="Brand & AI context" description="The AI marketing and support agents use this. Only include facts you approve: the AI will not invent offers or prices." />
      <CardBody>
        <form className="space-y-4" onSubmit={handleSubmit((brand) => save.mutate({ settings: { brand } }))}>
          <Field label="Company description"><Textarea rows={4} {...register('description')} /></Field>
          <Field label="Brand voice" hint="e.g. warm, concise, professional"><Input {...register('voice')} /></Field>
          <Field label="Target audience"><Textarea rows={2} {...register('targetAudience')} /></Field>
          <Field label="Marketing objectives"><Textarea rows={2} {...register('objectives')} /></Field>
          <Field label="Website"><Input {...register('website')} /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Logo link" hint="An https:// link to your logo (PNG or JPG). Shown at the top of designed emails."><Input placeholder="https://…/logo.png" {...register('logoUrl')} /></Field>
            <Controller name="color" control={control} render={({ field }) => <ColorField label="Brand colour" hint="Used for email buttons, links and banners. Each email can also have its own colours." value={field.value ?? ''} fallback="#1a5fd0" onChange={field.onChange} />} />
          </div>
          <Field label="Competitor information (supplied by you)"><Textarea rows={3} {...register('competitors')} /></Field>
          <Button type="submit" loading={save.isPending}>Save</Button>
        </form>
      </CardBody>
    </Card>
  );
}
