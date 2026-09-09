import type { Metadata } from 'next'
import { LoginForm } from '@/components/auth/LoginForm'

export const metadata: Metadata = {
  title: 'Sign In',
  description: 'Sign in to your ABEHA emergency healthcare access account',
}

export default function LoginPage() {
  return <LoginForm />
}
