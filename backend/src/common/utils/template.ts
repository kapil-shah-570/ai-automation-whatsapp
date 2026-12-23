/**
 * Safe {{placeholder}} interpolation. Supports dotted paths (customer.firstName) and
 * defaults ({{customer.firstName|there}}). No code execution.
 */
export const renderTemplate = (tpl: string, vars: Record<string, unknown>, escape?: (s: string) => string): string =>
  tpl.replace(/\{\{\s*([\w.]+)\s*(?:\|\s*([^}]*))?\}\}/g, (_m, path: string, fallback?: string) => {
    const val = path.split('.').reduce<unknown>((acc, k) => (acc && typeof acc === 'object' ? (acc as Record<string, unknown>)[k] : undefined), vars);
    if (val === undefined || val === null || val === '') return fallback?.trim() ?? '';
    return escape ? escape(String(val)) : String(val);
  });

/** HTML-escape a substituted value (customer data must never inject markup into email HTML). */
export const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export const customerTemplateVars = (c: { fullName?: string; email?: string; phone?: string; companyName?: string; country?: string; customFields?: Record<string, unknown> }) => {
  const [firstName, ...rest] = (c.fullName ?? '').trim().split(/\s+/);
  return {
    customer: {
      fullName: c.fullName,
      firstName,
      lastName: rest.join(' '),
      email: c.email,
      phone: c.phone,
      companyName: c.companyName,
      country: c.country,
      ...(c.customFields ?? {}),
    },
  };
};
