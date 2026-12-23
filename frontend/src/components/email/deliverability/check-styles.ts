import { CheckCircle2, AlertTriangle, XCircle, Info } from 'lucide-react';

/** Icon, colour and label for each check result. */
export const CHECK_ICON = { pass: CheckCircle2, warn: AlertTriangle, fail: XCircle, info: Info } as const;
export const CHECK_COLOR = { pass: 'text-green-600', warn: 'text-amber-600', fail: 'text-red-600', info: 'text-blue-600' } as const;
export const LEVEL = { good: { tone: 'green', label: 'Likely inbox' }, check: { tone: 'yellow', label: 'Check these' }, risky: { tone: 'red', label: 'Spam risk' } } as const;
