import { EventEmitter } from 'node:events';
import { logger } from '../common/logger';

/**
 * In-process domain event bus. Handlers must be fast and should hand off real work to BullMQ
 * (so it is durable and works when API and workers run as separate processes).
 */
/** Provenance for events caused by a workflow run (loop protection). */
export interface WfOrigin { depth: number; chain: string[]; runId: string }

export interface DomainEvents {
  'customer.created': { organizationId: string; customerId: string; source?: string };
  'customer.updated': { organizationId: string; customerId: string; changes: string[]; _wf?: WfOrigin };
  'tag.added': { organizationId: string; customerId: string; tags: string[]; _wf?: WfOrigin };
  'customers.imported': { organizationId: string; importId: string; customerIds: string[]; createdCount: number };
  'whatsapp.message_received': { organizationId: string; customerId: string; conversationId: string; messageId: string; text: string };
  'email.message_received': { organizationId: string; customerId: string; conversationId: string; messageId: string; text: string };
  'email.event': { organizationId: string; customerId?: string; messageId: string; event: string };
  'campaign.scheduled': { organizationId: string; campaignId: string };
  'campaign.completed': { organizationId: string; campaignId: string };
  'form.submitted': { organizationId: string; formKey: string; data: Record<string, unknown>; customerId?: string; eventId?: string };
  'webhook.received': { organizationId: string; hookKey: string; payload: unknown; customerId?: string; eventId?: string };
  'custom.event': { organizationId: string; name: string; payload: Record<string, unknown>; customerId?: string; eventId?: string; _wf?: WfOrigin };
  'approval.decided': { organizationId: string; approvalId: string; status: string; resourceType: string; resourceId: string };
  'job.dead_lettered': { organizationId?: string; queue: string; jobName: string; failedJobId: string; error: string };
  'conversation.escalated': { organizationId: string; conversationId: string; reason: string };
  /** An AI was connected, or the AI choices changed: it reads everything the business has. */
  'ai.changed': { organizationId: string };
  /** A person on the team sent a reply to a customer (the AI learns from it shortly after). */
  'message.agent_sent': { organizationId: string; conversationId: string; messageId: string; channel: 'whatsapp' | 'email' };
}
export type DomainEventName = keyof DomainEvents;

class TypedBus {
  private ee = new EventEmitter();
  constructor() { this.ee.setMaxListeners(50); }
  on<K extends DomainEventName>(name: K, fn: (payload: DomainEvents[K]) => unknown) {
    this.ee.on(name, (p) => {
      Promise.resolve()
        .then(() => fn(p))
        .catch((err) => logger.error({ err, event: name }, 'Event handler failed'));
    });
  }
  emit<K extends DomainEventName>(name: K, payload: DomainEvents[K]) {
    this.ee.emit(name, payload);
  }
  onAny(fn: (name: DomainEventName, payload: unknown) => unknown) {
    const orig = this.ee.emit.bind(this.ee);
    this.ee.emit = (name: string | symbol, ...args: unknown[]) => {
      Promise.resolve().then(() => fn(name as DomainEventName, args[0])).catch((err) => logger.error({ err }, 'onAny handler failed'));
      return orig(name, ...args);
    };
  }
}
export const bus = new TypedBus();
