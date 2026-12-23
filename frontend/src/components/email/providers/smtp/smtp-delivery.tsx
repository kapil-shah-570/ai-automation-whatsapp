/** SMTP mailboxes send no delivery updates: status stops at "sent". */
export function SmtpDelivery() {
  return <p className="text-xs text-muted">This provider has no delivery webhooks, so status stops at “sent”. Bounces arrive as replies in the mailbox.</p>;
}
