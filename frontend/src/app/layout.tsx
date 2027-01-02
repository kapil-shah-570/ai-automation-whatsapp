import type { Metadata } from 'next';
import './globals.css';
import { Providers } from '@/components/layout/providers';
import { SITE } from '@/config/site';

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: { default: 'AutomateAI', template: '%s · AutomateAI' },
  description: 'AI-powered business automation: CRM, WhatsApp, email, social, and workflows.',
};

// Applies the persisted theme before paint to avoid a flash.
const themeScript = `try{var t=JSON.parse(localStorage.getItem('aba-ui')||'{}').state?.theme||'system';if(t==='dark'||(t==='system'&&matchMedia('(prefers-color-scheme: dark)').matches))document.documentElement.classList.add('dark')}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-scroll-behavior="smooth" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
      <body><Providers>{children}</Providers></body>
    </html>
  );
}
