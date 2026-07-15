import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { gameBrand } from '@pokentara/config';
import '@pokentara/ui/tokens.css';
import '@pokentara/ui/base.css';
import './globals.css';

export const metadata: Metadata = {
  title: `Admin${gameBrand.website.metaTitleSuffix}`,
  description: `Administration portal for ${gameBrand.name}.`,
  icons: [{ rel: 'icon', url: gameBrand.logo.faviconPath, type: 'image/svg+xml' }],
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: gameBrand.colors.surfaceSunken,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
