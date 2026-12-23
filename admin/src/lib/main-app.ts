/** The customer-facing app (inbox, contacts, approvals) lives separately; admin pages link out to it. */
export const MAIN_APP_URL = process.env.NEXT_PUBLIC_MAIN_APP_URL ?? 'http://localhost:3000';
export const mainAppUrl = (path: string) => `${MAIN_APP_URL}${path}`;
