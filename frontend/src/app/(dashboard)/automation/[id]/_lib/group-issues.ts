import type { WfStep } from '@/types/api';

/** Splits server issues into per-step and general messages. */
export const groupIssues = (issues: string[], steps: WfStep[]) => {
  const byStep: Record<string, string[]> = {};
  const general: string[] = [];
  for (const i of issues) {
    const named = i.match(/Step "([^"]+)"/)?.[1];
    const idx = i.match(/^steps\.(\d+)\./)?.[1];
    const id = named ?? (idx !== undefined ? steps[Number(idx)]?.id : undefined);
    if (id) (byStep[id] ??= []).push(i.replace(/^steps\.\d+\./, '')); else general.push(i);
  }
  return { byStep, general };
};
