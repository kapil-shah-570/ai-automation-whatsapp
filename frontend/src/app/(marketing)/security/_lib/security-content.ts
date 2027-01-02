import type { DocSection } from '@/components/marketing';
import { mailto, SITE } from '@/config/site';

/** Only measures that exist in the code. Do not add certifications or guarantees. */
export const SECURITY: DocSection[] = [
  { id: 'account', title: 'Account security', body: [
    { list: [
      'New accounts confirm their email address with a one-time code.',
      'Passwords must meet a strength rule and are stored as bcrypt hashes, never as text.',
      'Sign-in, sign-up and password reset are rate limited to slow down guessing.',
      'Admins can disable a team member’s access and see sign-in activity.',
    ] },
  ] },
  { id: 'authentication', title: 'Authentication', body: [
    'You can sign in with a password or with Google. Access lasts 15 minutes at a time and is renewed in the background by a cookie that page scripts cannot read. Renewal codes change each time they are used and are stored only as hashes. If an old one is used again, that whole session is ended. Sessions also end after 7 days without use.',
  ] },
  { id: 'credentials', title: 'Credential protection', body: [
    'Passwords and keys for connected services are encrypted with AES-256-GCM before they are saved. After saving, the app shows only a masked version. They are left out of normal data requests, and secrets are removed from our logs.',
  ] },
  { id: 'tokens', title: 'API token handling', body: [
    'Access tokens for WhatsApp, email, social and AI services are used only on the server and are not sent to your browser. Disconnecting a service deletes its saved credentials from AutomateAI. We recommend that you also revoke the key at the provider.',
  ] },
  { id: 'webhooks', title: 'Webhook signature verification', body: [
    'Incoming events are checked before they are accepted. Those from Meta, Resend and Amazon must carry a valid signature, and an event with a missing or wrong signature is rejected. This stops others from sending fake messages or delivery results.',
  ] },
  { id: 'database', title: 'Database security', body: [
    'Access to the database requires credentials that are kept on the server. Each request is limited to the signed-in person’s organization, and automated tests check that one organization cannot read another’s data. Input is validated before it is used.',
  ] },
  { id: 'access', title: 'Access management', body: [
    'Every protected action checks that the person is signed in and has permission for it. Exports, audit logs and connections need their own permissions. Important actions, such as sign-ins, role changes, exports and changes to connections, are written to an audit log.',
  ] },
  { id: 'roles', title: 'User roles and permissions', body: [
    'Team members have one of these roles: organization admin, marketing manager, support agent, employee or viewer. A separate super admin role is used to run the platform. Give people the lowest role that lets them do their work.',
  ] },
  { id: 'infrastructure', title: 'Infrastructure protection', body: [
    { list: [
      'The website and API use HTTPS, and plain HTTP is redirected to it.',
      'Security headers, limits on which websites may call the API, and rate limits are in place.',
      'Uploads are limited by size and type, and their content is checked against the type.',
      'Web addresses entered by users are checked, so that they cannot be used to reach internal systems.',
    ] },
  ] },
  { id: 'incidents', title: 'Incident reporting', body: [
    `If you think an account or data has been exposed, email [${SITE.privacyEmail}](${mailto('AutomateAI security incident')}) straight away. Change your password, sign out, and revoke any key that may be affected. We will look into reports and inform affected customers as the law requires.`,
  ] },
  { id: 'disclosure', title: 'Responsible vulnerability disclosure', body: [
    `If you find a weakness, please report it privately to [${SITE.privacyEmail}](${mailto('AutomateAI vulnerability report')}) with the steps to reproduce it.`,
    { list: [
      'Use only your own account and test data.',
      'Do not view, change or delete other people’s data.',
      'Do not run denial-of-service, spam or social engineering tests.',
      'Give us a reasonable time to fix the problem before you publish it.',
    ] },
    'We do not currently run a paid bug bounty. Never include passwords, tokens or customer data in a report.',
  ] },
];
