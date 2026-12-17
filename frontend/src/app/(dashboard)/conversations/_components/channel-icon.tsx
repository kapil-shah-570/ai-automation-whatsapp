'use client';
import { Mail, MessageCircle } from 'lucide-react';
import { cn } from '@/lib/utils';

export const ChannelIcon = ({ channel, className }: { channel: string; className?: string }) => channel === 'email'
  ? <Mail className={cn('text-sky-600', className)} aria-label="Email" /> : <MessageCircle className={cn('text-green-600', className)} aria-label="WhatsApp" />;
