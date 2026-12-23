import { Card, CardBody, CardHeader } from '@/components/ui';

/** What the platform does automatically to keep email sending compliant. */
export function ComplianceCard() {
  return (
    <Card><CardHeader title="Compliance built in" /><CardBody><ul className="grid gap-2 text-sm text-muted sm:grid-cols-2">
      <li>• Every email includes List-Unsubscribe and one-click unsubscribe headers.</li>
      <li>• Marketing emails need opt-in consent and get an unsubscribe footer automatically.</li>
      <li>• Hard bounces and spam complaints add the address to the suppression list.</li>
      <li>• Open rates are estimates, because image proxies and privacy features affect tracking.</li>
      <li>• New senders can warm up: start at 50 a day and grow automatically (Connections → More options).</li>
      <li>• Campaigns pause themselves if bounces pass 5% or spam reports pass 0.3%.</li>
    </ul></CardBody></Card>
  );
}
