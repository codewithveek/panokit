import type { ReactNode } from 'react';

export const metadata = { title: 'Harbor Light Hotel · Panokit Next.js example' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body style={{ maxWidth: 960, margin: '0 auto', padding: 16, fontFamily: 'system-ui' }}>
        {children}
      </body>
    </html>
  );
}
