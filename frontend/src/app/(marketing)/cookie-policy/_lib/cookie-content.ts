import type { DocSection } from '@/components/marketing';
import { mailto, SITE } from '@/config/site';

/** Every cookie and storage key the website and app set. Keep this list complete when one is added. */
export const COOKIES: DocSection[] = [
  { id: 'what', title: 'What cookies are', body: [
    'Cookies are small pieces of text that a website saves in your browser. Browser storage (“local storage” and “session storage”) is similar, but stays in your browser and is not sent to the server by itself.',
  ] },
  { id: 'essential', title: 'Essential cookies', body: [
    'AutomateAI sets cookies only when you sign in or use “Continue with Google”. If you only read this website, no cookies are set. The cookies below are necessary for signing in, so they cannot be switched off separately.',
  ] },
  { id: 'authentication', title: 'Authentication cookies', body: [
    { table: { head: ['Cookie', 'Purpose', 'How long it lasts'], rows: [
      ['aba_rt', 'Keeps you signed in. Page scripts cannot read it.', 'Until you sign out, or 7 days without use'],
      ['aba_g', 'Protects the “Continue with Google” step. Encrypted.', 'Up to 10 minutes'],
      ['aba_gs', 'Remembers your Google name and email while you finish signing up. Encrypted.', 'Up to 30 minutes'],
    ] } },
  ] },
  { id: 'preferences', title: 'Preference storage', body: [
    'These settings are kept in your browser’s storage, not in cookies:',
    { table: { head: ['Name', 'Purpose', 'How long it lasts'], rows: [
      ['aba-ui', 'Light or dark theme, and menu layout', 'Until you clear it'],
      ['aba-last-active', 'When you last used the app, so that unused sessions can end', 'Removed when you sign out'],
      ['lead-finder-columns-v2', 'Columns you chose in Lead Finder', 'Until you clear it'],
      ['aba:alarm-muted', 'Whether you muted the alert sound', 'Until you close the tab'],
    ] } },
  ] },
  { id: 'analytics', title: 'Analytics cookies', body: [
    'We do not use analytics cookies or third-party analytics tools. Inside the app, our own server records the pages and actions of signed-in people. The [Privacy Policy](/privacy-policy#cookies) explains this.',
  ] },
  { id: 'third-party', title: 'Third-party cookies', body: [
    'We do not place advertising or social media cookies. When you choose “Continue with Google” or follow a link to another website, that website may set its own cookies under its own policy.',
  ] },
  { id: 'managing', title: 'Managing cookie preferences', body: [
    'Because we use only necessary cookies, there is no cookie banner to manage. You can see and delete cookies and site data in your browser’s privacy settings, and signing out removes the sign-in cookie.',
  ] },
  { id: 'disabling', title: 'Disabling cookies', body: [
    'You can block cookies in your browser. This website still works, but you will not be able to sign in to the app. Clearing site data resets your theme and layout.',
  ] },
  { id: 'contact', title: 'Contact information', body: [
    `Questions about cookies: [${SITE.privacyEmail}](${mailto('AutomateAI cookie question')}).`,
  ] },
];
