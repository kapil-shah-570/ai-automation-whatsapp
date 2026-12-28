/** Gmail API and Microsoft 365 send no delivery updates: status stops at "sent". */
export function GmailDelivery() {
  return <p className="text-xs text-muted">This provider has no delivery webhooks, so status stops at “sent”. Bounces arrive as replies in the mailbox.</p>;
}
