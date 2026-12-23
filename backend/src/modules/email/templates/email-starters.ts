import { OrganizationModel } from '../../organizations/organization.model';
import { toEmailHtml, toPlainText, type EmailLook } from '../../../common/utils/rich-text';

/**
 * Ready-made professional email designs to start a template from: logo, banner, headings, bold key facts, a
 * call-to-action button, dividers and a footer, in the business's own colour. [Square brackets] are for the
 * business to fill in; {{…}} are personalised per customer when sent.
 */
interface Starter { key: string; name: string; category: 'marketing' | 'transactional' | 'follow_up'; subject: string; banner?: { title: string; subtitle?: string }; body: string }

const LINK = 'https://example.com/add-your-link';

const STARTERS = (site: string): Starter[] => [
  {
    key: 'promotion', name: 'Promotion / offer', category: 'marketing', subject: '[Offer name]: [benefit] for you, {{customer.firstName|there}}',
    banner: { title: '[Big offer headline]', subtitle: '[One line about the offer, e.g. 20% off all rooms this week]' },
    body: `Hi {{customer.fullName|there}},

[One or two sentences: what the offer is and why it is good for the customer.]

## Why you'll love it
- **[Benefit one]**: [short explanation]
- **[Benefit two]**: [short explanation]
- **[Benefit three]**: [short explanation]

[button: Get the offer](${site})

---

### Offer details
Valid until **[date]**. [Any conditions, e.g. minimum order, while stocks last.]

Questions? Just reply to this email and we will help.

Best regards,
[Your name]`,
  },
  {
    key: 'newsletter', name: 'Newsletter / update', category: 'marketing', subject: "What's new at [business] this [month]",
    banner: { title: "What's new this [month]", subtitle: '[A short line about this edition]' },
    body: `Hi {{customer.fullName|there}},

[A warm opening line about what this update covers.]

## [First story headline]
[Two or three sentences about it.] [Read more](${site})

---

## [Second story headline]
[Two or three sentences about it.]

1. [Tip or step one]
2. [Tip or step two]
3. [Tip or step three]

---

## Coming up
**[Date]**: [event or launch]

[button: Learn more](${site})

Thanks for being with us,
[Your name]`,
  },
  {
    key: 'welcome', name: 'Welcome', category: 'transactional', subject: 'Welcome to [business], {{customer.firstName|there}}!',
    banner: { title: 'Welcome to [business]!', subtitle: "We're glad you're here." },
    body: `Hi {{customer.fullName|there}},

Thank you for joining us. Here is how to get the most out of [business]:

1. **[First step]**: [what to do and why]
2. **[Second step]**: [what to do and why]
3. **[Third step]**: [what to do and why]

[button: Get started](${site})

---

Need help? Reply to this email or [contact our team](${site}). We usually answer within **[time]**.

Warm regards,
[Your name]`,
  },
  {
    key: 'follow_up', name: 'Follow-up', category: 'follow_up', subject: 'Following up on [topic], {{customer.firstName|there}}',
    body: `Hi {{customer.fullName|there}},

I wanted to follow up on [what you talked about or sent].

### Quick recap
- [Point one]
- [Point two]
- **Next step:** [what you suggest]

[button: Contact us](${site})

If now isn't a good time, just let me know when suits you better.

Best regards,
[Your name]`,
  },
  {
    key: 'event', name: 'Event invitation', category: 'marketing', subject: "You're invited: [event name] on [date]",
    banner: { title: "You're invited: [event name]", subtitle: '[Date] · [Time] · [Place]' },
    body: `Hi {{customer.fullName|there}},

We'd love to see you at **[event name]**. [One sentence about what makes it special.]

## What to expect
- [Highlight one]
- [Highlight two]
- [Highlight three]

### Details
**Date:** [date]
**Time:** [time]
**Place:** [address]

[button: Reserve your spot](${site})

See you there,
[Your name]`,
  },
];

/** The starter designs rendered with the organization's logo, colour, name and website. */
export const emailStarters = async (orgId: string) => {
  const org = await OrganizationModel.findById(orgId).select('name settings.brand').lean();
  const b = ((org?.settings ?? {}) as { brand?: { website?: string; logoUrl?: string; color?: string } }).brand ?? {};
  const site = b.website?.trim() ? (/^https?:\/\//i.test(b.website.trim()) ? b.website.trim() : `https://${b.website.trim()}`) : LINK;
  const look: EmailLook = { color: b.color, brandName: org?.name, logoUrl: b.logoUrl, website: b.website, footer: 'You receive this email because you are a customer of ours.', unsubscribe: true };
  return STARTERS(site).map((s) => ({
    key: s.key, name: s.name, category: s.category, subject: s.subject,
    // For the editor: the formatted text and design the HTML is made from.
    source: s.body, design: 'branded' as const, banner: s.banner,
    html: toEmailHtml(s.body, { ...look, banner: s.banner, ...(s.category === 'marketing' ? {} : { footer: undefined, unsubscribe: false }) }),
    text: toPlainText(s.body),
  }));
};
