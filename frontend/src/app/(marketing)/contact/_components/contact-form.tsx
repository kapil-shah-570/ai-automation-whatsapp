'use client';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowRight, Loader2 } from 'lucide-react';
import { api, errorMessage } from '@/lib/api-client';
import { cn } from '@/lib/utils';
import { contactSchema, toPayload, type ContactForm as Form } from '../_lib/contact-schema';
import { fieldClass } from '../_lib/field-styles';
import { FormField } from './form-field';
import { FormSuccess } from './form-success';
import { TopicPicker } from './topic-picker';

/** Contact form. Sends to POST /website/contact; no account needed. */
export function ContactForm() {
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, reset, control, formState: { errors, isSubmitting } } = useForm<Form>({
    resolver: zodResolver(contactSchema),
    defaultValues: { topic: 'demo', name: '', email: '', phone: '', company: '', message: '', website: '' },
  });
  const [topic, message] = useWatch({ control, name: ['topic', 'message'] });

  const onSubmit = async (v: Form) => {
    setError(null);
    try {
      await api.post('/website/contact', toPayload(v));
      setSentTo(v.name);
      reset();
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return (
    <div className="rounded-3xl border border-default bg-surface p-6 shadow-[0_1px_0_var(--border),0_40px_80px_-50px_rgb(0_0_0/0.4)] sm:p-9">
      {sentTo !== null ? <FormSuccess name={sentTo} onReset={() => setSentTo(null)} /> : (
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-6" noValidate>
          <TopicPicker value={topic} field={register('topic')} />
          {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">{error}</p>}
          <div className="grid gap-5 sm:grid-cols-2">
            <FormField label="Your name" error={errors.name?.message}><input autoComplete="name" className={cn(fieldClass, 'h-12')} {...register('name')} /></FormField>
            <FormField label="Work email" error={errors.email?.message}><input type="email" autoComplete="email" className={cn(fieldClass, 'h-12')} {...register('email')} /></FormField>
            <FormField label="Phone or WhatsApp" optional error={errors.phone?.message}><input type="tel" autoComplete="tel" className={cn(fieldClass, 'h-12')} {...register('phone')} /></FormField>
            <FormField label="Company" optional error={errors.company?.message}><input autoComplete="organization" className={cn(fieldClass, 'h-12')} {...register('company')} /></FormField>
          </div>
          <FormField label="Message" error={errors.message?.message}>
            <textarea rows={5} placeholder="Tell us about your business and what you would like to automate." className={cn(fieldClass, 'resize-y py-3 leading-relaxed')} {...register('message')} />
          </FormField>
          {/* Honeypot: hidden from people and screen readers. */}
          <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
            <label>Website<input tabIndex={-1} autoComplete="off" {...register('website')} /></label>
          </div>
          <div className="flex flex-col-reverse gap-4 border-t border-default pt-6 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-muted">We use your details only to reply to you. <span className="font-mono tabular-nums">{message?.length ?? 0}/5000</span></p>
            <button type="submit" disabled={isSubmitting} className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-primary px-7 text-[15px] font-semibold transition hover:bg-[var(--color-brand-700)] disabled:opacity-60">
              {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}Send message{!isSubmitting && <ArrowRight className="h-4 w-4" />}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
