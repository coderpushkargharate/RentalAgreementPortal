import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { UiProvider } from '@/components/ui';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'RentSetu — Doorstep Rent Agreement Service', template: '%s · RentSetu' },
  description: 'Book a verified local agent to prepare your rent / leave and license agreement at your doorstep. Track the visit live and download your agreement.',
  applicationName: 'RentSetu',
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#1d766d',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-IN">
      <body>
        <UiProvider>{children}</UiProvider>
      </body>
    </html>
  );
}
