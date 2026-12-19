import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'PostPilot — Social Video & Photo Publishing Platform',
  description: 'Publish videos and photos to YouTube, Facebook, Instagram, LinkedIn, and Twitter (X).',
  icons: {
    icon: '/logo.jpg',
    shortcut: '/logo.jpg',
    apple: '/logo.jpg',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
