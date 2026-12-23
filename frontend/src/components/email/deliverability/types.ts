/** Shapes returned by the email deliverability API. */
export type CheckStatus = 'pass' | 'warn' | 'fail' | 'info';
export interface DomainReport { domain: string; provider?: string; overall: CheckStatus; checks: { key: string; label: string; status: CheckStatus; detail: string; fix?: string }[] }
export interface SenderReport {
  provider: string; accountKey: string; fromEmail: string; status: string; domain: DomainReport;
  capacity: { dailyCap: number | null; reason: string | null; warmupDay: number | null; sentToday: number; remainingToday: number | null; daysNeeded: number | null };
}
export interface InboxCheckResult { overall: 'good' | 'check' | 'risky'; content: { level: 'good' | 'check' | 'risky'; score: number; issues: { severity: 'high' | 'medium' | 'low'; message: string; fix?: string }[] }; sender: SenderReport | null }
