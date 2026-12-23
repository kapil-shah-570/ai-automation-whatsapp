/**
 * Meta's WhatsApp error codes most people hit, in plain words with what to do.
 * https://developers.facebook.com/docs/whatsapp/cloud-api/support/error-codes
 */
const EXPLAINED: Record<string, string> = {
  131030: 'This number is not on your allowed list. Your connected WhatsApp number is Meta\'s test number, which only messages up to 5 numbers you add in Meta (WhatsApp → API Setup → "To"). Add your own business phone number in Meta to message anyone.',
  131026: 'This number does not use WhatsApp, or has an old WhatsApp version.',
  131047: 'More than 24 hours since this person last wrote to you. Send a template approved by WhatsApp instead.',
  131049: 'Meta chose not to deliver this promotion to keep people\'s inboxes healthy (they got many marketing messages lately). Try again in a few days.',
  131050: 'This person has stopped marketing messages from your business on WhatsApp.',
  131051: 'This kind of message is not supported.',
  131056: 'Too many messages to this person in a short time. Wait a little before sending again.',
  132000: 'The number of variables does not match the template.',
  132001: 'This template does not exist in WhatsApp (in this language), or is not approved yet.',
  132015: 'This template is paused by WhatsApp because of low quality. Edit it or use another one.',
  132016: 'This template was disabled by WhatsApp because of low quality.',
  133010: 'Your WhatsApp number is not registered yet. Finish setting it up in Meta (WhatsApp → API Setup).',
  368: 'Your WhatsApp number is temporarily blocked by Meta for policy reasons. Check Meta Business Support.',
  190: 'WhatsApp rejected the access token. Paste a permanent access token on the Connections page.',
};

/** Plain-words message for a WhatsApp error (Meta's own text when the code is not one we explain). */
export const explainWaError = (code: unknown, fallback: string) => {
  const text = EXPLAINED[String(code ?? '')];
  return text ? `${text} (WhatsApp error ${code})` : fallback;
};
