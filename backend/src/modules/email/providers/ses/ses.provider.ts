import { z } from 'zod';
import type { ProviderDefinition } from '../../../integrations/provider-registry';
import { httpJson } from '../../../../common/utils/http';
import { senderConfig, senderFields } from '../shared/email-provider';
import { signAws } from './sigv4';

const SES_REGIONS = ['us-east-1', 'us-east-2', 'us-west-2', 'ca-central-1', 'sa-east-1', 'eu-west-1', 'eu-west-2', 'eu-central-1', 'eu-north-1', 'ap-south-1', 'ap-southeast-1', 'ap-southeast-2', 'ap-northeast-1']
  .map((r) => ({ value: r, label: r }));

/** Amazon SES: lowest cost for large volumes. */
export const sesProvider: ProviderDefinition = {
  provider: 'ses', label: 'Amazon SES', category: 'email', badge: 'Best for 50,000+/day', multiAccount: true, accountKeyFrom: 'fromEmail',
  description: 'Lowest cost for large volumes (about $0.10 per 1,000 emails). Takes a little longer to set up.',
  credentialsSchema: z.object({ accessKeyId: z.string().min(16), secretAccessKey: z.string().min(20) }),
  configSchema: senderConfig.extend({ region: z.string().regex(/^[a-z]{2}-[a-z]+-\d$/, 'e.g. us-east-1'), configurationSet: z.string().optional() }),
  fields: [
    { key: 'accessKeyId', label: 'Access key ID', secret: true, required: true, placeholder: 'AKIA…' },
    { key: 'secretAccessKey', label: 'Secret access key', secret: true, required: true },
    { key: 'region', label: 'Region (where you set up SES)', type: 'select', required: true, options: SES_REGIONS },
    ...senderFields,
    { key: 'configurationSet', label: 'Configuration set (for delivery/bounce tracking)', advanced: true },
  ],
  steps: [
    { text: 'Open Amazon SES in the AWS console and pick a region (remember it).', url: 'https://console.aws.amazon.com/ses/home' },
    { text: 'Identities → Create identity → Domain. Add the DNS records shown until the domain is "Verified".' },
    { text: 'Account dashboard → "Request production access" so you can email everyone (new accounts start in a test sandbox).' },
    { text: 'IAM → Users → Create user → attach "AmazonSESFullAccess" → Security credentials → Create access key. Copy both keys.', url: 'https://console.aws.amazon.com/iam/home#/users' },
  ],
  requirements: ['AWS access key with SES permission', 'A verified domain in SES', 'Production access for sending to everyone'],
  docsUrl: 'https://docs.aws.amazon.com/ses/latest/dg/send-email-api.html',
  test: async (c, cfg) => {
    const url = `https://email.${cfg.region}.amazonaws.com/v2/email/account`;
    const r = await httpJson(url, { headers: signAws({ method: 'GET', url, region: cfg.region, service: 'ses', accessKeyId: c.accessKeyId, secretAccessKey: c.secretAccessKey }) });
    return r.ok ? { ok: true, message: `SES account OK (production access: ${r.data?.ProductionAccessEnabled ? 'yes' : 'no, sandbox'})`, details: { sendQuota: r.data?.SendQuota } } : { ok: false, message: `SES: ${r.data?.message ?? r.status}` };
  },
};
