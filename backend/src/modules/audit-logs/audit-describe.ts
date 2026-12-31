/** Audit entries in plain words, for people who do not know the internal action names. */
const TITLES: Record<string, string> = {
  'auth.register': 'Signed up', 'auth.invitation_accepted': 'Joined through an invitation', 'auth.login': 'Signed in', 'auth.login_failed': 'Failed sign-in attempt',
  'auth.logout': 'Signed out', 'auth.logout_all': 'Signed out of all devices', 'auth.google_linked': 'Linked a Google account',
  'auth.password_changed': 'Changed password', 'auth.password_reset': 'Reset password', 'auth.password_reset_requested': 'Password reset requested',
  'signup.accepted': 'Accepted a signup', 'signup.rejected': 'Rejected a signup',
  'user.invited': 'Invited someone to the team', 'invitation.revoked': 'Cancelled an invitation', 'invitation.resent': 'Sent an invitation again',
  'user.updated': 'Changed someone\'s role or status', 'user.password_set_by_admin': 'Set a new password for someone', 'user.account_changed_by_admin': 'Changed someone\'s account',
  'user.reset_link_sent_by_admin': 'Sent someone a password reset link', 'user.signed_out_by_admin': 'Signed someone out of all devices', 'user.work_handed_over': 'Moved someone\'s work to another person',
  'user.admin_created_from_env': 'Main admin account created from server settings', 'user.admin_updated_from_env': 'Main admin account updated from server settings',
  'customer.exported': 'Downloaded contacts', 'customer.data_exported': 'Downloaded one contact\'s data', 'customer.deleted_permanently': 'Deleted a contact forever', 'customer.consent_changed': 'Changed a contact\'s permission to be messaged',
  'customer.consent_bulk_opt_in': 'Marked contacts as agreed to be messaged', 'customer.archived': 'Archived a contact', 'customer.merged': 'Merged duplicate contacts',
  'import.uploaded': 'Uploaded a contact file', 'import.started': 'Started importing contacts', 'import.cancelled': 'Cancelled an import',
  'suppression.added': 'Blocked an address from getting messages', 'suppression.removed': 'Unblocked an address',
  'lead_search.created': 'Searched for leads', 'lead_search.imported': 'Added leads to contacts', 'leads.imported': 'Added leads to contacts', 'leads.exported': 'Downloaded leads',
  'campaign.created': 'Created a bulk send', 'campaign.updated': 'Changed a bulk send', 'campaign.deleted': 'Deleted a bulk send', 'campaign.bulk_deleted': 'Deleted bulk sends', 'campaign.send-now': 'Sent a scheduled bulk send now', 'campaign.pause': 'Paused a bulk send', 'campaign.resume': 'Resumed a bulk send', 'campaign.cancel': 'Cancelled a bulk send',
  'conversation.taken_over': 'Took over a chat from the AI', 'conversation.resolved': 'Closed a chat', 'conversation.updated': 'Changed a chat', 'message.test_sent': 'Sent a test message', 'messages.exported': 'Downloaded message records', 'email.sent': 'Sent an email', 'email_footer.updated': 'Changed the email footer', 'email_open_tracking.updated': 'Changed open tracking of emails',
  'integration.connected': 'Connected an account', 'integration.disconnected': 'Disconnected an account', 'organization.updated': 'Changed organization settings', 'audit_log.exported': 'Downloaded the audit log',
  'whatsapp.webhook_token_revealed': 'Viewed the WhatsApp webhook token', 'trained_answer.bulk': 'Added many trained answers', 'ai.relearn': 'Asked the AI to learn again', 'chat_memory.forgotten': 'Made the AI forget learned replies',
};
export const describeAudit = (action: string) => {
  const known = TITLES[action];
  if (known) return known;
  const s = action.replace(/[._-]/g, ' ');
  return s.charAt(0).toUpperCase() + s.slice(1);
};
/** Actions whose plain-language name contains the text, so a search for what is on screen finds it. */
export const actionsNamed = (text: string) => Object.keys(TITLES).filter((a) => TITLES[a]!.toLowerCase().includes(text.toLowerCase()));

const METHODS: Record<string, string> = { google: 'Google', password: 'password', email: 'an email code', setup: 'the server settings' };
const ID = /^[a-f0-9]{24}$/i;
const words = (k: string) => k.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[._]/g, ' ').toLowerCase();
const show = (v: unknown): string => {
  if (typeof v === 'boolean') return v ? 'yes' : 'no';
  if (typeof v === 'string') return ID.test(v) ? '' : v.slice(0, 120);
  if (typeof v === 'number') return String(v);
  if (Array.isArray(v)) { const s = v.map(show).filter(Boolean); return s.length ? s.slice(0, 5).join(', ') + (s.length > 5 ? ` and ${s.length - 5} more` : '') : ''; }
  return v && typeof v === 'object' && !(v instanceof Date) ? Object.keys(v).map(words).join(', ') : '';
};
/** What was recorded with the entry, as "role: viewer · count: 3". Internal ids are left out. */
export const auditDetails = (metadata: unknown) => {
  if (!metadata || typeof metadata !== 'object') return '';
  return Object.entries(metadata).map(([k, v]) => {
    const text = k === 'method' && typeof v === 'string' ? METHODS[v] ?? v : show(v);
    return text && `${words(k)}: ${text}`;
  }).filter(Boolean).join(' · ').slice(0, 400);
};

/** Kinds of entry offered as filters: names of audited actions, and addresses of actions recorded without an audit entry. */
const KINDS = {
  signin: [/^auth\./, /^\/auth\//],
  people: [/^(user|invitation|signup)\./, /^\/(users|admin|roles)(\/|$)/],
  contacts: [/^(customer|import|segment|custom_field|suppression|lead_search|leads|task)\./, /^\/(customers|imports|segments|custom-fields|suppressions|lead-finder|tasks)(\/|$)/],
  messages: [/^(campaign|conversation|messages?|email|email_template|email_footer|email_open_tracking|marketing)\.|^whatsapp\.template/, /^\/(campaigns|conversations|messaging|email|marketing|whatsapp\/templates)(\/|$)/],
  ai: [/^(ai|chat_memory|knowledge|trained_answer)\./, /^\/(ai|chat-memory|knowledge-base|trained-answers)(\/|$)/],
} as const;
export const AUDIT_KINDS = ['signin', 'people', 'contacts', 'messages', 'ai', 'other'] as const;
export type AuditKind = (typeof AUDIT_KINDS)[number];
const all = (i: 0 | 1) => new RegExp(Object.values(KINDS).map((k) => k[i].source).join('|'));
/** Database conditions for one kind: [on audit actions, on recorded addresses]. */
export const kindFilter = (kind: AuditKind) => (kind === 'other' ? [{ $not: all(0) }, { $not: all(1) }] : KINDS[kind]);
export const kindOf = (action: string | undefined, path: string | undefined): AuditKind =>
  (Object.keys(KINDS) as (keyof typeof KINDS)[]).find((k) => (action ? KINDS[k][0].test(action) : KINDS[k][1].test(path ?? ''))) ?? 'other';
