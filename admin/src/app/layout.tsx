import type { Metadata } from 'next';
import './globals.css';
import { Providers } from '@/components/layout/providers';

export const metadata: Metadata = {
  title: { default: 'Admin · AutomateAI', template: '%s · Admin' },
  description: 'Admin control center: team activity, user controls and tasks.',
  robots: { index: false, follow: false },
};

const themeScript = `try{var t=JSON.parse(localStorage.getItem('aba-admin-ui')||'{}').state?.theme||'system';if(t==='dark'||(t==='system'&&matchMedia('(prefers-color-scheme: dark)').matches))document.documentElement.classList.add('dark')}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
      <body><Providers>{children}</Providers></body>
    </html>
  );
}
