export const LEAD_STATUSES = ['new', 'contacted', 'qualified', 'proposal', 'customer', 'lost'] as const;
export const CONSENT_STATUSES = ['opted_in', 'opted_out', 'unknown'] as const;
export const IMPORT_FIELD_LABELS: Record<string, string> = {
  fullName: 'Full name', firstName: 'First name', lastName: 'Last name', phone: 'Phone', email: 'Email', companyName: 'Company',
  country: 'Country (ISO-2)', 'address.city': 'City', 'address.line1': 'Address', 'address.state': 'State', 'address.postalCode': 'Postal code',
  category: 'Category', tags: 'Tags', source: 'Source', leadStatus: 'Lead status', preferredLanguage: 'Language', notes: 'Notes',
};
export const RULE_FIELD_LABELS: Record<string, string> = {
  fullName: 'Name', email: 'Email', phone: 'Phone', companyName: 'Company', country: 'Country', category: 'Category', source: 'Source',
  leadStatus: 'Lead status', preferredLanguage: 'Language', tags: 'Tags', assignedTo: 'Assigned to (user id)',
  'consent.whatsapp.status': 'WhatsApp consent', 'consent.email.status': 'Email consent', 'consent.sms.status': 'SMS consent',
  'communicationPreferences.doNotContact': 'Do not contact', 'communicationPreferences.preferredChannel': 'Preferred channel',
  'address.city': 'City', createdAt: 'Created', lastActivityAt: 'Last activity', lastContactedAt: 'Last contacted', lastInboundAt: 'Last inbound message',
};
export const OPERATOR_LABELS: Record<string, string> = {
  eq: 'is', neq: 'is not', in: 'is any of', nin: 'is none of', contains: 'contains', not_contains: 'does not contain', starts_with: 'starts with',
  exists: 'is set', not_exists: 'is empty', gt: '>', gte: '≥', lt: '<', lte: '≤', older_than_days: 'more than N days ago', within_days: 'within last N days',
};
