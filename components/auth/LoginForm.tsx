'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Building2, Eye, EyeOff, Loader2, ShieldCheck, Siren, Stethoscope, UserRound } from 'lucide-react'
import { createClient } from '@/services/supabase/client'
import { loginSchema, type LoginFormValues } from '@/lib/validations/auth'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { FormField } from '@/components/ui/form-field'
import { Alert } from '@/components/shared/Alert'
import { cn } from '@/lib/utils'

export type DemoRoleKey = 'patient' | 'doctor' | 'hospital_staff' | 'admin' | 'emergency_personnel'
export interface DemoRoleOptionProps {
  role: DemoRoleKey
  quickLogin: boolean
  prefillEmail: string | null
}

const ROLE_CARDS: Record<DemoRoleKey, { label: string; description: string; icon: React.ElementType; tone: string }> = {
  patient: { label: 'Patient', description: 'View own records and manage consent', icon: UserRound,
    tone: 'text-brand-700 bg-brand-50' },
  doctor: { label: 'Doctor', description: 'Consented records and AI decision support', icon: Stethoscope,
    tone: 'text-brand-700 bg-brand-50' },
  hospital_staff: { label: 'Hospital Staff', description: 'Facility, patient directory and record metadata', icon: Building2,
    tone: 'text-brand-700 bg-brand-50' },
  admin: { label: 'Admin', description: 'Users, hospitals and the access audit trail', icon: ShieldCheck,
    tone: 'text-brand-700 bg-brand-50' },
  emergency_personnel: { label: 'Emergency Personnel', description: 'Command Centre and the emergency patient workflow', icon: Siren,
    tone: 'text-emergency-700 bg-emergency-50' },
}

const redirectPaths: Record<string, string> = {
  patient: '/patient',
  doctor: '/doctor',
  hospital_staff: '/staff',
  emergency_personnel: '/emergency',
  admin: '/admin',
}

export function LoginForm({ demoOptions = [] }: { demoOptions?: DemoRoleOptionProps[] }) {
  const router = useRouter()
  const [showPassword, setShowPassword] = useState(false)
  const [serverError, setServerError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [quickRole, setQuickRole] = useState<DemoRoleKey | null>(null)
  const [selectedRole, setSelectedRole] = useState<DemoRoleKey | null>(null)
  const passwordRef = useRef<HTMLInputElement | null>(null)

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
  })
  const passwordField = register('password')

  const onSubmit = async (values: LoginFormValues) => {
    setIsLoading(true)
    setServerError(null)

    const supabase = createClient()
    const { error } = await supabase.auth.signInWithPassword({
      email: values.email,
      password: values.password,
    })

    if (error) {
      setServerError(
        error.message === 'Invalid login credentials'
          ? 'Invalid email or password. Please try again.'
          : error.message
      )
      setIsLoading(false)
      return
    }

    // Fetch or self-heal profile before redirect
    try {
      const res = await fetch('/api/auth/profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      })

      if (res.ok) {
        const { profile } = await res.json()
        router.push(redirectPaths[profile?.role] ?? '/patient')
        router.refresh()
        return
      }
    } catch {
      // Fallback to direct client read
    }

    const { data: profile } = await supabase
      .from('users_profile')
      .select('role')
      .single()

    router.push(redirectPaths[profile?.role ?? 'patient'])
    router.refresh()
  }

  const chooseRole = async (option: DemoRoleOptionProps) => {
    setServerError(null)
    setSelectedRole(option.role)
    if (!option.quickLogin) {
      // Manual sign-in for this role: prefill the synthetic demo email only when configured.
      if (option.prefillEmail) setValue('email', option.prefillEmail, { shouldValidate: false })
      passwordRef.current?.focus()
      return
    }
    setQuickRole(option.role)
    try {
      const res = await fetch('/api/auth/demo-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: option.role }),
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok || typeof body.redirect !== 'string') {
        setServerError(body?.error?.message ?? 'Demo sign-in failed. Use the form below.')
        setQuickRole(null)
        return
      }
      router.push(body.redirect)
      router.refresh()
    } catch {
      setServerError('Demo sign-in failed. Use the form below.')
      setQuickRole(null)
    }
  }

  const busy = isLoading || quickRole !== null
  const selected = demoOptions.find((o) => o.role === selectedRole)

  return (
    <div className="p-5 sm:p-6">
      <div className="mb-5">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">Sign in to ABEHA</h1>
        <p className="mt-1 text-sm text-muted-foreground">Choose a role to explore the academic demo, or sign in below.</p>
      </div>

      {demoOptions.length > 0 && (
        <section aria-label="Demo role shortcuts" className="mb-5">
          <p className="section-label mb-2">Demo roles</p>
          <div className="grid grid-cols-1 gap-2.5 min-[420px]:grid-cols-2">
            {demoOptions.map((option) => {
              const card = ROLE_CARDS[option.role]
              const Icon = card.icon
              const isSelected = selectedRole === option.role
              return (
                <button
                  key={option.role}
                  type="button"
                  disabled={busy}
                  onClick={() => chooseRole(option)}
                  aria-pressed={isSelected}
                  aria-label={`${card.label}: ${option.quickLogin ? 'continue as demo user' : 'sign in manually'}`}
                  className={cn(
                    'group flex flex-col items-start gap-1.5 rounded-lg border bg-card p-3 text-left transition-colors',
                    'hover:border-border-strong hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card',
                    'disabled:cursor-not-allowed disabled:opacity-60',
                    isSelected ? 'border-primary bg-brand-50/50' : 'border-border',
                    option.role === 'emergency_personnel' && 'min-[420px]:col-span-2'
                  )}
                >
                  <span className={cn('mb-0.5 flex h-8 w-8 items-center justify-center rounded-md', card.tone)} aria-hidden>
                    {quickRole === option.role ? <Loader2 className="h-4 w-4 animate-spin" /> : <Icon className="h-4 w-4" />}
                  </span>
                  <span className="text-sm font-semibold text-foreground">{card.label}</span>
                  <span className="text-xs leading-snug text-muted-foreground">{card.description}</span>
                  <span className="mt-auto pt-1 text-xs font-medium text-primary">
                    {option.quickLogin ? (quickRole === option.role ? 'Signing in…' : 'Continue as demo user →') : 'Sign in manually →'}
                  </span>
                  {!option.quickLogin && (
                    <span className="text-2xs text-muted-foreground">Demo account not configured</span>
                  )}
                </button>
              )
            })}
          </div>
        </section>
      )}

      {serverError && (
        <div className="mb-4">
          <Alert variant="error" message={serverError} />
        </div>
      )}

      {demoOptions.length > 0 && <p className="divider-label mb-4">or sign in with an account</p>}
      <form onSubmit={handleSubmit(onSubmit)} noValidate>
        {selected && !selected.quickLogin && (
          <p className="mb-3 rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
            Signing in as <span className="font-medium text-foreground">{ROLE_CARDS[selected.role].label}</span>.
            Enter the existing synthetic account&apos;s credentials.
          </p>
        )}
        <div className="space-y-4">
          <FormField label="Email address" error={errors.email?.message} required>
            <Input
              id="email"
              type="email"
              placeholder="you@hospital.org"
              autoComplete="email"
              {...register('email')}
            />
          </FormField>

          <FormField label="Password" htmlFor="password" error={errors.password?.message} required>
            <div className="relative">
              <Input
                id="password"
                type={showPassword ? 'text' : 'password'}
                placeholder="••••••••"
                autoComplete="current-password"
                className="pr-10"
                {...passwordField}
                ref={(el) => {
                  passwordField.ref(el)
                  passwordRef.current = el
                }}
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

          <Button type="submit" size="lg" className="w-full" disabled={busy}>
            {isLoading && <Loader2 className="h-4 w-4 animate-spin" />}
            {isLoading ? 'Signing in...' : 'Sign in'}
          </Button>
        </div>
      </form>

      <p className="mt-6 text-center text-sm text-muted-foreground">
        Don&apos;t have an account?{' '}
        <Link
          href="/register"
          className="font-medium text-primary underline-offset-4 hover:underline"
        >
          Create account
        </Link>
      </p>
    </div>
  )
}
