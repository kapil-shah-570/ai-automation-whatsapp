/** Countries offered in the phone field, with the time zones used to pre-select the visitor's own. */
export interface DialCountry { iso: string; name: string; dial: string; zones?: string[] }

export const DIAL_COUNTRIES: DialCountry[] = [
  { iso: 'NP', name: 'Nepal', dial: '977', zones: ['Asia/Kathmandu', 'Asia/Katmandu'] },
  { iso: 'IN', name: 'India', dial: '91', zones: ['Asia/Kolkata', 'Asia/Calcutta'] },
  { iso: 'BD', name: 'Bangladesh', dial: '880', zones: ['Asia/Dhaka'] },
  { iso: 'BT', name: 'Bhutan', dial: '975', zones: ['Asia/Thimphu'] },
  { iso: 'LK', name: 'Sri Lanka', dial: '94', zones: ['Asia/Colombo'] },
  { iso: 'PK', name: 'Pakistan', dial: '92', zones: ['Asia/Karachi'] },
  { iso: 'AE', name: 'United Arab Emirates', dial: '971', zones: ['Asia/Dubai'] },
  { iso: 'SA', name: 'Saudi Arabia', dial: '966', zones: ['Asia/Riyadh'] },
  { iso: 'QA', name: 'Qatar', dial: '974', zones: ['Asia/Qatar'] },
  { iso: 'KW', name: 'Kuwait', dial: '965', zones: ['Asia/Kuwait'] },
  { iso: 'OM', name: 'Oman', dial: '968', zones: ['Asia/Muscat'] },
  { iso: 'BH', name: 'Bahrain', dial: '973', zones: ['Asia/Bahrain'] },
  { iso: 'MY', name: 'Malaysia', dial: '60', zones: ['Asia/Kuala_Lumpur', 'Asia/Kuching'] },
  { iso: 'SG', name: 'Singapore', dial: '65', zones: ['Asia/Singapore'] },
  { iso: 'TH', name: 'Thailand', dial: '66', zones: ['Asia/Bangkok'] },
  { iso: 'ID', name: 'Indonesia', dial: '62', zones: ['Asia/Jakarta', 'Asia/Makassar', 'Asia/Jayapura'] },
  { iso: 'PH', name: 'Philippines', dial: '63', zones: ['Asia/Manila'] },
  { iso: 'CN', name: 'China', dial: '86', zones: ['Asia/Shanghai'] },
  { iso: 'HK', name: 'Hong Kong', dial: '852', zones: ['Asia/Hong_Kong'] },
  { iso: 'JP', name: 'Japan', dial: '81', zones: ['Asia/Tokyo'] },
  { iso: 'KR', name: 'South Korea', dial: '82', zones: ['Asia/Seoul'] },
  { iso: 'AU', name: 'Australia', dial: '61', zones: ['Australia/Sydney', 'Australia/Melbourne', 'Australia/Brisbane', 'Australia/Perth', 'Australia/Adelaide'] },
  { iso: 'NZ', name: 'New Zealand', dial: '64', zones: ['Pacific/Auckland'] },
  { iso: 'GB', name: 'United Kingdom', dial: '44', zones: ['Europe/London'] },
  { iso: 'IE', name: 'Ireland', dial: '353', zones: ['Europe/Dublin'] },
  { iso: 'DE', name: 'Germany', dial: '49', zones: ['Europe/Berlin'] },
  { iso: 'FR', name: 'France', dial: '33', zones: ['Europe/Paris'] },
  { iso: 'IT', name: 'Italy', dial: '39', zones: ['Europe/Rome'] },
  { iso: 'ES', name: 'Spain', dial: '34', zones: ['Europe/Madrid'] },
  { iso: 'NL', name: 'Netherlands', dial: '31', zones: ['Europe/Amsterdam'] },
  { iso: 'PT', name: 'Portugal', dial: '351', zones: ['Europe/Lisbon'] },
  { iso: 'US', name: 'United States', dial: '1', zones: ['America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles', 'America/Phoenix', 'America/Anchorage', 'Pacific/Honolulu'] },
  { iso: 'CA', name: 'Canada', dial: '1', zones: ['America/Toronto', 'America/Vancouver', 'America/Edmonton', 'America/Winnipeg', 'America/Halifax'] },
  { iso: 'BR', name: 'Brazil', dial: '55', zones: ['America/Sao_Paulo'] },
  { iso: 'MX', name: 'Mexico', dial: '52', zones: ['America/Mexico_City'] },
  { iso: 'ZA', name: 'South Africa', dial: '27', zones: ['Africa/Johannesburg'] },
  { iso: 'NG', name: 'Nigeria', dial: '234', zones: ['Africa/Lagos'] },
  { iso: 'KE', name: 'Kenya', dial: '254', zones: ['Africa/Nairobi'] },
  { iso: 'EG', name: 'Egypt', dial: '20', zones: ['Africa/Cairo'] },
];

/** The visitor's country from their time zone, then their browser region; Nepal when neither is in the list. */
export const guessDialCountry = (): string => {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const byZone = DIAL_COUNTRIES.find((c) => c.zones?.includes(zone));
    if (byZone) return byZone.iso;
    const region = navigator.language.split('-')[1]?.toUpperCase();
    if (region && DIAL_COUNTRIES.some((c) => c.iso === region)) return region;
  } catch {
    /* no Intl or navigator: fall through */
  }
  return 'NP';
};
