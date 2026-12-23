import { z } from 'zod';
import { registerProvider } from '../integrations/provider-registry';
import { testGooglePlacesKey } from './sources/google-places';
import { testSerpApiKey } from './sources/serpapi';

/** Optional paid keys for Lead Finder. The free OpenStreetMap search needs neither. */
export const registerLeadFinderProviders = () => {
  registerProvider({
    provider: 'google_places', label: 'Google Places API', category: 'leads', badge: 'Paid',
    description: 'Lead Finder: official Google business data (phone, website, rating). Pay-as-you-go with a monthly free allowance from Google.',
    credentialsSchema: z.object({ apiKey: z.string().trim().min(20, 'API key is required') }),
    configSchema: z.object({}).passthrough(),
    fields: [{ key: 'apiKey', label: 'Google Cloud API key', secret: true, required: true, placeholder: 'AIza…', hint: 'Restrict the key to "Places API (New)" in Google Cloud.' }],
    steps: [
      { text: 'Open Google Cloud Console and create (or pick) a project with billing enabled.', url: 'https://console.cloud.google.com/' },
      { text: 'APIs & Services → Library → enable "Places API (New)".', url: 'https://console.cloud.google.com/apis/library/places.googleapis.com' },
      { text: 'APIs & Services → Credentials → Create credentials → API key. Restrict it to Places API (New).', url: 'https://console.cloud.google.com/apis/credentials' },
      { text: 'Paste the key here and press "Save & test".' },
    ],
    requirements: ['A Google Cloud project with billing enabled', 'Places API (New) enabled', 'An API key restricted to Places API (New)'],
    docsUrl: 'https://developers.google.com/maps/documentation/places/web-service/text-search',
    test: (creds) => testGooglePlacesKey(String(creds.apiKey)),
  });
  registerProvider({
    provider: 'serpapi', label: 'SerpAPI (Google Maps results)', category: 'leads', badge: 'Free tier',
    description: 'Lead Finder: the businesses Google Maps shows, with phones and websites. 100 free searches a month, paid plans for more.',
    credentialsSchema: z.object({ apiKey: z.string().trim().min(20, 'API key is required') }),
    configSchema: z.object({}).passthrough(),
    fields: [{ key: 'apiKey', label: 'SerpAPI key', secret: true, required: true, hint: 'Shown on your SerpAPI dashboard under "Your Private API Key".' }],
    steps: [
      { text: 'Create a free SerpAPI account.', url: 'https://serpapi.com/users/sign_up' },
      { text: 'Open "Api Key" in your dashboard and copy the private key.', url: 'https://serpapi.com/manage-api-key' },
      { text: 'Paste it here and press "Save & test".' },
    ],
    requirements: ['A SerpAPI account (free plan: 100 searches/month)'],
    docsUrl: 'https://serpapi.com/google-maps-api',
    test: (creds) => testSerpApiKey(String(creds.apiKey)),
  });
};
