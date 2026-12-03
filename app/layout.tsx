import type { Metadata } from 'next';
import localFont from 'next/font/local';
import type { ReactNode } from 'react';
import { GLADOS_UI, OBELISK_ACCENT, OBELISK_MODE, obeliskPaletteCss } from '@/design/obelisk-palette';
import './globals.css';
import './g-kit-base.css';
import './g-kit.css';
import './jarvis.css';

export const metadata: Metadata = {
  title: 'Jarvis · Agentic OS',
};

// The Geist fonts, copied from FounderOS (commit e26392c, app/fonts) with the
// variables its stylesheet and Tailwind config read. OFL-1.1: see
// THIRD-PARTY-NOTICES.md.
const fontGeist = localFont({ src: './fonts/Geist[wght].ttf', display: 'swap', variable: '--font-sans' });
const fontGeistMono = localFont({ src: './fonts/GeistMono[wght].ttf', display: 'swap', variable: '--font-mono' });

/**
 * The G kit's CSS applies only under data-ui="glados" on <html>, so Jarvis
 * sets it here, with the Obelisk palette as the accent and the dark mode the
 * Obelisk is drawn in.
 */
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${fontGeist.variable} ${fontGeistMono.variable}`} data-ui={GLADOS_UI} data-accent={OBELISK_ACCENT} data-mode={OBELISK_MODE}>
      <head>
        <style id="obelisk-palette" dangerouslySetInnerHTML={{ __html: obeliskPaletteCss() }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
