import type { DocGroup } from '@/components/marketing';
import { mailto, SITE } from '@/config/site';

const WEBHOOK_HOST = 'https://apiautomateai.stareurogroup.com/api/webhooks/whatsapp';

/** Guides. Names in bold are the labels used in the app: change them here when a button or page is renamed. */
export const HELP: DocGroup[] = [
  { id: 'start', title: 'Getting started', items: [
    { id: 'getting-started', title: 'Getting started', body: [
      'A good order for setting things up:',
      { steps: ['[Create your account](#create-account).', '[Connect WhatsApp](#connect-whatsapp), an [email account](#connect-gmail), or both.', 'Connect an AI provider under **Connections → AI** if you want automatic replies.', 'Add [trained answers](#trained-answers) and [documents](#knowledge-base).', '[Import your contacts](#import-contacts).', 'Turn on [AI replies](#ai-replies) or send a first small [campaign](#email-campaigns).'] },
      'You can use only the parts you need. Some pages are visible only to admins.',
    ] },
    { id: 'create-account', title: 'Creating an account', body: [
      { steps: ['Open [Create an account](/register).', 'Enter your organization, name, email, phone and a strong password, or choose **Continue with Google**.', 'With email, enter the 6-digit code we send you. It expires after 10 minutes; check your spam folder if you do not see it.', 'If your account needs approval, you can sign in once it is accepted.'] },
      'To add colleagues, open **Team**, choose **Invite a team member** and pick a role.',
    ] },
  ] },
  { id: 'whatsapp', title: 'WhatsApp', items: [
    { id: 'connect-whatsapp', title: 'Connecting WhatsApp Business', body: [
      'You need a Meta business portfolio and a phone number for WhatsApp Business.',
      { steps: [
        'In [Meta for Developers](https://developers.facebook.com/apps), create an app of type Business and add the WhatsApp product.',
        '[Add and verify your real business number](#register-number). Meta’s free test number is only for trying things out.',
        'In WhatsApp → API Setup, choose your real number and copy its **Phone number ID** and **WhatsApp Business Account ID**.',
        'In App settings → Basic, copy the **App secret**.',
        'In [Business Settings → System users](https://business.facebook.com/settings/system-users), create an admin system user, assign your app and WhatsApp account to it, and generate a token with whatsapp_business_messaging and whatsapp_business_management that never expires.',
        'In AutomateAI, open **Connections → WhatsApp**, paste the values and press **Save & test**.',
        'Publish (make live) your Meta app, so that real messages are delivered.',
      ] },
      { note: 'Enter tokens and secrets only in the Connections page. Never send them by email or chat.' },
    ] },
    { id: 'webhooks', title: 'Configuring webhooks', body: [
      'The webhook is how WhatsApp delivers customer messages to AutomateAI. It is normally set up for you when you connect. To check it, open **Settings → WhatsApp Integration**.',
      { steps: [
        'Press **Connect automatically**.',
        `If that does not work, open your Meta app → WhatsApp → Configuration. Copy the callback URL and verify token from the AutomateAI page. The callback URL is ${WEBHOOK_HOST}.`,
        'Press **Verify and save** in Meta.',
        'Subscribe to **messages** and **message_template_status_update**. You do not need the other fields.',
        'Send a WhatsApp message to your business number from another phone. “Last webhook received” should change.',
      ] },
      'If it says Verified but no messages arrive, check that your Meta app is published and that you connected your real number, not the test number.',
    ] },
    { id: 'register-number', title: 'Registering a business phone number', body: [
      { steps: [
        'Choose a number that can receive an SMS or a call. If it is used in the WhatsApp app now, check Meta’s instructions first, because moving it can affect that app.',
        'In [WhatsApp Manager](https://business.facebook.com/wa/manage/phone-numbers/), choose **Add phone number** and enter your business name and number.',
        'Enter the code Meta sends to the number.',
        'Make sure its status is **Connected**. If it stays pending, register it for the Cloud API with a two-step PIN in Meta.',
        'Connect its Phone number ID in AutomateAI.',
      ] },
      'Meta reviews the display name, and may ask you to verify your business before raising your limits.',
    ] },
    { id: 'whatsapp-templates', title: 'Creating WhatsApp templates', body: [
      'You need an approved template to write to someone who has not messaged you in the last 24 hours.',
      { steps: ['Open **WhatsApp templates** and create a new template.', 'Choose a name, language and category: marketing, utility or authentication.', 'Write the text and add buttons if you need them.', 'Choose **Send to WhatsApp for review**. Meta approves or rejects it, and the status updates in the app.'] },
      'A template saved as “ready now, no approval” can be sent only to people who wrote to you in the last 24 hours.',
    ] },
  ] },
  { id: 'email', title: 'Email', items: [
    { id: 'connect-gmail', title: 'Connecting Gmail', body: [
      '**The simple way: an app password**',
      { steps: ['Turn on 2-Step Verification in your Google Account.', 'Create an [app password](https://myaccount.google.com/apppasswords).', 'In **Connections → Send emails**, enter your Gmail address and the app password, then press **Save & test**.'] },
      '**With Google authorization:** choose the Gmail option in Connections and follow the steps shown there. It needs your own Google Cloud project and gives permission to send only.',
      'To let your team or the AI answer incoming email, also connect the mailbox under **Receive emails**. Gmail has a daily sending limit, so use Resend or Amazon SES for large campaigns.',
    ] },
    { id: 'connect-smtp', title: 'Connecting SMTP', body: [
      { steps: ['Open **Connections → Send emails** and choose the email account option.', 'Enter the address. Server settings are found automatically for many providers.', 'Enter the mailbox password. For cPanel it is your webmail password.', 'Press **Save & test**. This checks the login and sends nothing.'] },
      'If settings are not found, ask your provider for the SMTP server and port. Port 465 or 587 is usual.',
    ] },
    { id: 'connect-resend', title: 'Connecting Resend', body: [
      { steps: ['Create an account at [resend.com](https://resend.com/signup).', 'Add your [domain](https://resend.com/domains) and put the DNS records it shows at your domain provider. Wait for “Verified”.', 'Create an [API key](https://resend.com/api-keys) with sending access.', 'In **Connections → Send emails → Resend**, paste the key and a sender address on that domain, then press **Save & test**.', 'To see deliveries and bounces, add the webhook signing secret in the advanced settings.'] },
    ] },
  ] },
  { id: 'contacts', title: 'Contacts', items: [
    { id: 'import-contacts', title: 'Importing Excel and CSV contacts', body: [
      { steps: ['Prepare an .xlsx or .csv file with column names in the first row. In Excel files, the first sheet is used.', 'Open **Imports** and drop the file there.', 'Match each column to a field. You can keep other columns as custom fields.', 'Choose the default country for numbers without a country code, and the consent of these contacts.', 'Press **Start import**. Rows with problems are listed in an error report you can download.'] },
      { note: 'Choose “Opted in” only if these people really agreed to marketing. Imported contacts are never messaged automatically.' },
    ] },
    { id: 'manage-contacts', title: 'Managing contacts', body: [
      { list: ['**Find:** search by name, phone, email or company, and filter by status, tag or segment.', '**Update:** open a contact to edit details, consent, notes and tasks, and see its history.', '**Group:** use tags, or make a **Segment** from rules.', '**Hide:** archive a contact you do not need now. You can restore it.', '**Delete:** choose **Delete permanently** to remove the contact and its conversations. This cannot be undone.'] },
    ] },
  ] },
  { id: 'campaigns', title: 'Campaigns', items: [
    { id: 'email-campaigns', title: 'Creating email campaigns', body: [
      { steps: ['Open **Send Email** for a quick message, or **Campaigns → New campaign** for more options.', 'Choose who receives it: a segment, a tag, a file or people you pick.', 'Write the subject and message, or start from an email template.', 'Press **Send a test to me** and check it on your phone.', 'Send now or schedule it.'] },
      'Marketing goes only to contacts with email consent. Large sends may be spread over several days to protect your sender reputation. See the [Email Marketing Policy](/email-policy).',
    ] },
    { id: 'whatsapp-campaigns', title: 'Creating WhatsApp campaigns', body: [
      { steps: ['Make sure your template is [approved](#whatsapp-templates).', 'Open **Send WhatsApp** or **Campaigns → New campaign**.', 'Choose the recipients and the approved template, and fill in its details.', 'Read the summary: it shows who will get it and who is skipped, and why.', 'Send now or schedule it. Follow sent, delivered, read and failed in the campaign.'] },
      'Start small. Too many blocks or failures lower your number’s quality at Meta. See the [WhatsApp Messaging Policy](/whatsapp-policy).',
    ] },
  ] },
  { id: 'ai', title: 'AI replies', items: [
    { id: 'ai-replies', title: 'Configuring AI auto-replies', body: [
      { steps: ['Connect an AI provider under **Connections → AI**.', 'Add [trained answers](#trained-answers) or [documents](#knowledge-base).', 'Open **AI Auto-Reply** and follow the setup checklist.', 'Choose how careful the AI should be. “Careful” hands more questions to your team.', 'Use **Try it** to test real questions.', 'Turn on **Reply to WhatsApp messages**, **Reply to emails**, or both.'] },
      'Read the first replies in the **Inbox** and correct what is wrong. See the [AI Usage Policy](/ai-policy).',
    ] },
    { id: 'trained-answers', title: 'Adding trained answers', body: [
      { steps: ['Open **Trained answers** and add a question and its answer.', 'Add other ways customers ask the same thing.', 'Choose **Send exactly** to send your words unchanged, or **AI writes the reply** to let the AI use them.', 'Save, then test the question.'] },
      'You can also add many at once from an Excel or document file, or let the app find common questions in your past chats.',
    ] },
    { id: 'knowledge-base', title: 'Uploading knowledge base documents', body: [
      { steps: ['Open **Knowledge Base**.', 'Choose **Upload file** (PDF, Word .docx, text, Markdown, HTML or CSV), **Add a web page** or **Add text**.', 'Wait until it is processed, and check that it is enabled.', 'Use **Test retrieval** to see what is found for a question.'] },
      'Short, clear and current documents work best. A scanned PDF without readable text cannot be searched. Do not upload confidential information that customers must not see.',
    ] },
  ] },
  { id: 'workflows', title: 'Workflows', items: [
    { id: 'manage-workflows', title: 'Managing workflows', body: [
      'For common needs, open **Automations** and switch on a ready-made one. To build your own:',
      { steps: ['Open **Workflows → New workflow**, or start from a template.', 'Choose the trigger, such as a new message or a new contact.', 'Add steps: send a message, wait, check a condition, add a tag, create a task or ask for approval.', 'Save the draft and run it with a test contact.', 'Publish it. Open the execution history to see every run and retry a failed step.'] },
      'Workflows follow the same consent, quiet hours and frequency limits as campaigns.',
    ] },
  ] },
  { id: 'troubleshooting', title: 'Troubleshooting and support', items: [
    { id: 'common-errors', title: 'Troubleshooting common errors', body: [
      { table: { head: ['What you see', 'What to do'], rows: [
        ['Recipient phone number not in allowed list (131030)', 'You connected Meta’s test number. Connect your real number, or add the recipient to the allowed list in Meta for a test.'],
        ['You could not subscribe to some of the fields … permissions error', 'In Meta → WhatsApp → Configuration, unsubscribe the webhook fields you do not use and keep messages and message_template_status_update. Then try again.'],
        ['WhatsApp messages do not arrive', 'Check [the webhook](#webhooks), that the Meta app is published, and that the real number is connected.'],
        ['Access key expired', 'Temporary tokens last about a day. Create a permanent system user token and save it in Connections.'],
        ['Message needs a template', 'More than 24 hours passed since the customer last wrote. Use an approved template.'],
        ['Email login failed', 'For Gmail and Yahoo use an app password, not your normal password. For others, try the password in webmail first.'],
        ['Emails go to spam', 'Set up SPF, DKIM and DMARC, send less at first, and write only to people who agreed.'],
        ['The AI does not reply', 'Check that an AI provider is connected, replies are turned on, and there is an answer or document for the question.'],
        ['Error 400: redirect_uri_mismatch (Google)', 'The address of the app is missing in the Google OAuth client. This is set by the platform’s operator: please contact us.'],
      ] } },
      'In **Connections**, open the logs of a service to see its latest errors, and use the test button after each change.',
    ] },
    { id: 'contact-support', title: 'Contacting support', body: [
      `Use the [contact form](/contact) and choose “Help with my account”, or email [${SITE.contact.email}](${mailto('AutomateAI support', SITE.contact.email)}).`,
      { list: ['Your organization name and the page you were on.', 'What you did, what you expected, and the exact error text.', 'The time it happened, and a screenshot without personal details.'] },
      { note: 'Never send passwords, one-time codes, access tokens, app secrets or API keys.' },
    ] },
  ] },
];
