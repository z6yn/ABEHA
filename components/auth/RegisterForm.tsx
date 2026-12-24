'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Eye, EyeOff, Loader2, MailCheck } from 'lucide-react'
import { createClient } from '@/services/supabase/client'
import { registerSchema, type RegisterFormValues } from '@/lib/validations/auth'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { FormField } from '@/components/ui/form-field'
import { Alert } from '@/components/shared/Alert'

const REGISTERABLE_ROLES: { role: 'patient' | 'doctor'; label: string; desc: string }[] = [
  { role: 'patient', label: 'Patient', desc: 'Manage your medical records & consent' },
  { role: 'doctor', label: 'Doctor', desc: 'Request & review clinical patient records' },
]

export function RegisterForm() {
  const router = useRouter()
  const [showPassword, setShowPassword] = useState(false)
  const [serverError, setServerError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [isEmailSent, setIsEmailSent] = useState(false)
  const [submittedEmail, setSubmittedEmail] = useState('')

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: { role: 'patient' },
  })

  const selectedRole = watch('role')

  const onSubmit = async (values: RegisterFormValues) => {
    setIsLoading(true)
    setServerError(null)

    const supabase = createClient()

    // 1. Create auth user with metadata & explicit redirect target
    const emailRedirectTo =
      typeof window !== 'undefined'
        ? `${window.location.origin}/auth/callback`
        : undefined

    const { data: authData, error: signUpError } = await supabase.auth.signUp({
      email: values.email,
      password: values.password,
      options: {
        emailRedirectTo,
        data: {
          full_name: values.full_name,
          role: values.role,
        },
      },
    })

    if (signUpError || !authData.user) {
      const msg = signUpError?.message ?? 'Registration failed. Please try again.'
      const lower = msg.toLowerCase()
      if (lower.includes('already registered') || lower.includes('already exists')) {
        setServerError('An account with this email already exists. Please sign in instead.')
      } else if (lower.includes('rate limit') || lower.includes('over_email_send_rate_limit')) {
        setServerError('Email rate limit reached for Supabase verification. Please wait a few minutes before trying again or sign in if already confirmed.')
      } else {
        setServerError(msg)
      }
      setIsLoading(false)
      return
    }

    // 2. If email confirmation is required, session will be null
    // Never attempt client-side DB inserts with an anonymous client
    if (!authData.session) {
      setSubmittedEmail(values.email)
      setIsEmailSent(true)
      setIsLoading(false)
      return
    }

    // 3. If session is available immediately, complete profile through secure server endpoint
    try {
      const res = await fetch('/api/auth/profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: values.role }),
      })

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}))
        throw new Error(errData.error || 'Failed to initialize profile')
      }

      const { profile } = await res.json()
      const redirectPaths: Record<string, string> = {
        patient: '/patient',
        doctor: '/doctor',
      }

      router.push(redirectPaths[profile.role] ?? '/patient')
      router.refresh()
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Profile setup failed. Please try signing in.'
      setServerError(message)
      setIsLoading(false)
    }
  }

  if (isEmailSent) {
    return (
      <div className="p-5 text-center sm:p-6" role="status">
        <div className="mx-auto mb-4 flex h-10 w-10 items-center justify-center rounded-md bg-brand-50 text-brand-600">
          <MailCheck className="h-5 w-5" aria-hidden />
        </div>
        <h1 className="text-xl font-semibold tracking-tight text-foreground">Verify your email</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          We sent an account activation link to{' '}
          <span className="break-all font-semibold text-foreground">{submittedEmail}</span>.
        </p>
        <p className="mt-2 text-xs text-muted-foreground">
          Please check your email and click the confirmation link, then sign in to access your account.
        </p>
        <div className="mt-6">
          <Button asChild className="w-full">
            <Link href="/login">Go to sign in</Link>
          </Button>
        </div>
      </div>
    )
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="p-5 sm:p-6" noValidate>
      <div className="mb-6">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">Create account</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          For the academic demo. Use a synthetic name and email — never real patient details.
        </p>
      </div>

      {serverError && (
        <div className="mb-4">
          <Alert variant="error" message={serverError} />
        </div>
      )}

      <div className="space-y-4">
        <FormField label="Full name" error={errors.full_name?.message} required>
          <Input
            id="full_name"
            type="text"
            placeholder="Your name"
            autoComplete="name"
            {...register('full_name')}
          />
        </FormField>

        <FormField label="Email address" error={errors.email?.message} required>
          <Input
            id="register-email"
            type="email"
            placeholder="you@hospital.org"
            autoComplete="email"
            {...register('email')}
          />
        </FormField>

        <FormField
          label="Role"
          htmlFor="role"
          error={errors.role?.message}
          required
          description="Other roles are assigned by an administrator."
        >
          <Select
            value={selectedRole}
            onValueChange={(value) => setValue('role', value as 'patient' | 'doctor')}
          >
            <SelectTrigger id="role">
              <SelectValue placeholder="Select your role" />
            </SelectTrigger>
            <SelectContent>
              {REGISTERABLE_ROLES.map((r) => (
                <SelectItem key={r.role} value={r.role}>
                  <div className="flex flex-col py-0.5">
                    <span className="font-medium text-foreground">{r.label}</span>
                    <span className="text-xs text-muted-foreground">{r.desc}</span>
                  </div>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>

        <FormField label="Password" htmlFor="register-password" error={errors.password?.message} required>
          <div className="relative">
            <Input
              id="register-password"
              type={showPassword ? 'text' : 'password'}
              placeholder="••••••••"
              autoComplete="new-password"
              className="pr-10"
              {...register('password')}
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              aria-pressed={showPassword}
              className="absolute right-1 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {showPassword ? <EyeOff className="h-4 w-4" aria-hidden /> : <Eye className="h-4 w-4" aria-hidden />}
            </button>
          </div>
        </FormField>

        <FormField
          label="Confirm password"
          error={errors.confirm_password?.message}
          required
        >
          <Input
            id="confirm_password"
            type="password"
            placeholder="••••••••"
            autoComplete="new-password"
            {...register('confirm_password')}
          />
        </FormField>

        <Button type="submit" size="lg" className="w-full" disabled={isLoading}>
          {isLoading && <Loader2 className="h-4 w-4 animate-spin" />}
          {isLoading ? 'Creating account…' : 'Create account'}
        </Button>
      </div>

      <p className="mt-6 text-center text-sm text-muted-foreground">
        Already have an account?{' '}
        <Link href="/login" className="font-medium text-primary underline-offset-4 hover:underline">
          Sign in
        </Link>
      </p>
    </form>
  )
}
