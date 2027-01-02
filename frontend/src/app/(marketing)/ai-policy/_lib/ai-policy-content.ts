import type { DocSection } from '@/components/marketing';
import { mailto, SITE } from '@/config/site';

export const AI_POLICY: DocSection[] = [
  { id: 'how', title: 'How AI-generated responses work', body: [
    'AI replies are optional and are switched on by an admin. When a message arrives:',
    { steps: ['If it matches a trained answer set to “send exactly”, that answer is sent as it was written.', 'Otherwise the AI works out what is being asked, using the recent conversation.', 'AutomateAI searches the business’s trained answers, documents and, if switched on, past replies.', 'If it is confident enough, it replies. If not, the conversation goes to the team.'] },
  ] },
  { id: 'trained-answers', title: 'Trained answers', body: [
    'Trained answers are questions and answers that the business writes. They can be sent word for word, or used by the AI to write a reply. The business must keep them correct and up to date.',
  ] },
  { id: 'knowledge', title: 'Knowledge base information', body: [
    'The business can add documents, web pages and notes. Parts that match a question are given to the AI so that it answers from them. Add only content you have the right to use and that customers may see: anything in the knowledge base could appear in a reply.',
  ] },
  { id: 'providers', title: 'AI providers', body: [
    'Each business connects its own provider: OpenAI, Google Gemini, Grok (xAI), Meta AI or another compatible service. Different providers can be used for customer replies and for other tasks. The provider’s terms and prices apply.',
  ] },
  { id: 'processing', title: 'Customer message processing', body: [
    'The customer’s message, recent conversation and matching business content are sent to the chosen provider to create the answer. Photos and voice notes are included if those features are on. AutomateAI does not train AI models on this data. Whether the provider may use it depends on its terms. The [Privacy Policy](/privacy-policy#ai) has the details.',
  ] },
  { id: 'accuracy', title: 'AI accuracy limitations', body: [
    'AI can misunderstand a question, miss context, use old information, or translate poorly. A confident tone does not mean that an answer is right. Check prices, dates, availability and policies at their source.',
  ] },
  { id: 'hallucination', title: 'Hallucination risks', body: [
    'AI sometimes states things that are not true. AutomateAI reduces this by asking the AI to answer from the business’s own content, by requiring a minimum confidence, and by handing over when it is unsure. This lowers the risk but does not remove it.',
  ] },
  { id: 'review', title: 'Human review', body: [
    'Teams can read every automatic reply in the inbox, test answers before going live, and choose how careful the AI should be. Review replies often, especially in the first weeks and after changing your documents.',
  ] },
  { id: 'escalation', title: 'Escalation to human agents', body: [
    'The assistant hands a conversation to the team when it is unsure, when a topic is sensitive, such as refunds, legal or medical questions, or when a customer asks for a person. The customer can be told that someone will follow up. Someone must watch the inbox and answer.',
  ] },
  { id: 'sensitive', title: 'Sensitive information handling', body: [
    'Do not put passwords, card details, health records or other sensitive data in trained answers or documents, and do not ask customers for them in a chat. AutomateAI is not designed for emergencies or for medical, legal or financial advice. When learning from past chats is on, names, email addresses and long numbers are hidden in the saved examples. Such filters can miss something.',
  ] },
  { id: 'marketing', title: 'AI-generated marketing content', body: [
    'AI can draft messages, emails and social posts. Before you send or publish a draft, check that its claims are true, that you have the rights to its text and pictures, and that it follows advertising rules. Consent rules are the same whoever wrote the text.',
  ] },
  { id: 'responsibilities', title: 'User responsibilities', body: [
    { list: ['Tell customers that they may be talking to an assistant where the law requires it, and never claim it is a person.', 'Do not use AI to deceive, discriminate, harass or make important decisions about people without human review.', 'Keep your content current, and turn AI replies off if they are not working well.', 'You are responsible for messages sent from your account, including automatic ones.'] },
  ] },
  { id: 'reporting', title: 'Reporting incorrect responses', body: [
    'If a business’s assistant gave you a wrong answer, tell that business or ask for a person in the chat.',
    `If you use AutomateAI, correct the trained answer or document, then test the question again. If the problem continues, email [${SITE.contact.email}](${mailto('AutomateAI incorrect AI response', SITE.contact.email)}) with the question, the answer and the date. Remove personal details first.`,
  ] },
];
