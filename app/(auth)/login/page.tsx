import type { Metadata } from 'next'
import { LoginForm } from '@/components/auth/LoginForm'
import { getDemoRoleOptions } from '@/services/auth/demo-login'

export const metadata: Metadata = {
  title: 'Sign In',
  description: 'Sign in to your ABEHA emergency healthcare access account',
}

// Reads server-only demo configuration at request time; only booleans and synthetic emails reach the client.
export const dynamic = 'force-dynamic'

export default function LoginPage() {
  return <LoginForm demoOptions={getDemoRoleOptions()} />
}
