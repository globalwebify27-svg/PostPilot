import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'PostPilot — Event-Driven Video Publishing Platform',
  description: 'Zero-cron BullMQ + Redis + MongoDB + Cloudinary social video automation platform',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
