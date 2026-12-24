import type { Metadata } from 'next'
import { Inter, JetBrains_Mono } from 'next/font/google'
import { ThemeProvider } from '@/components/shared/ThemeProvider'
import './globals.css'

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
})

const mono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-mono',
  display: 'swap',
})

export const metadata: Metadata = {
  title: {
    template: '%s | ABEHA',
    default: 'ABEHA — Emergency Healthcare Access Framework',
  },
  description:
    'AI-Assisted Blockchain-Enabled Emergency Healthcare Access and Consent Management Framework. Academic prototype inspired by ABDM architecture.',
  keywords: ['healthcare', 'emergency', 'IPFS', 'blockchain', 'consent', 'ABDM'],
  robots: 'noindex, nofollow', // Academic prototype — not for public indexing
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" className={`${inter.variable} ${mono.variable}`} suppressHydrationWarning>
      <body className="min-h-screen bg-background font-sans antialiased">
        <ThemeProvider>
          {children}
        </ThemeProvider>
      </body>
    </html>
  )
}
