'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Eye, EyeOff, Loader2 } from 'lucide-react'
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
import { type Role } from '@/lib/utils'

const REGISTERABLE_ROLES: { role: Role; label: string; desc: string }[] = [
  { role: 'patient', label: 'Patient', desc: 'Manage your medical records & consent' },
  { role: 'doctor', label: 'Doctor', desc: 'Request & review clinical patient records' },
  { role: 'hospital_staff', label: 'Hospital Staff', desc: 'Facility management & hospital registry' },
  { role: 'emergency_personnel', label: 'Emergency Personnel', desc: 'Authorized break-glass emergency response' },
  { role: 'admin', label: 'Administrator', desc: 'Audit oversight & system governance' },
]

export function RegisterForm() {
  const router = useRouter()
  const [showPassword, setShowPassword] = useState(false)
  const [serverError, setServerError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)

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

    // 1. Create auth user
    const { data: authData, error: signUpError } = await supabase.auth.signUp({
      email: values.email,
      password: values.password,
      options: {
        data: {
          full_name: values.full_name,
          role: values.role,
        },
      },
    })

    if (signUpError || !authData.user) {
      setServerError(signUpError?.message ?? 'Registration failed. Please try again.')
      setIsLoading(false)
      return
    }

    // 2. Create users_profile record
    const { error: profileError } = await supabase.from('users_profile').insert({
      user_id: authData.user.id,
      email: values.email,
      full_name: values.full_name,
      role: values.role,
    })

    if (profileError) {
      setServerError('Account created but profile setup failed. Please contact support.')
      setIsLoading(false)
      return
    }

    // 3. If patient, create patient record
    if (values.role === 'patient') {
      await supabase.from('patients').insert({
        user_id: authData.user.id,
        full_name: values.full_name,
        date_of_birth: '1990-01-01', // Placeholder — completed in profile setup
        gender: 'prefer_not_to_say',
      })
    }

    const redirectPaths: Record<string, string> = {
      patient: '/patient',
      doctor: '/doctor',
      hospital_staff: '/staff',
      emergency_personnel: '/emergency',
      admin: '/admin',
    }

    router.push(redirectPaths[values.role])
    router.refresh()
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="p-6" noValidate>
      <div className="mb-6">
        <h2 className="text-lg font-semibold text-foreground">Create account</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Join the ABEHA healthcare network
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
            placeholder="Dr. Priya Sharma"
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
          error={errors.role?.message}
          required
          description="Select your role in the healthcare system"
        >
          <Select
            value={selectedRole}
            onValueChange={(value) => setValue('role', value as Role)}
          >
            <SelectTrigger id="role">
              <SelectValue placeholder="Select your role" />
            </SelectTrigger>
            <SelectContent>
              {REGISTERABLE_ROLES.map((r) => (
                <SelectItem key={r.role} value={r.role}>
                  <div className="flex flex-col py-0.5">
                    <span className="font-medium text-foreground">{r.label}</span>
                    <span className="text-[10px] text-muted-foreground">{r.desc}</span>
                  </div>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>

        <FormField label="Password" error={errors.password?.message} required>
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
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              tabIndex={-1}
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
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

        <Button type="submit" className="w-full" disabled={isLoading}>
          {isLoading && <Loader2 className="h-4 w-4 animate-spin" />}
          {isLoading ? 'Creating account...' : 'Create account'}
        </Button>
      </div>

      <p className="mt-6 text-center text-sm text-muted-foreground">
        Already have an account?{' '}
        <Link href="/login" className="font-medium text-primary hover:underline">
          Sign in
        </Link>
      </p>
    </form>
  )
}
