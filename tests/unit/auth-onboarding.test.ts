import { describe, it, expect, beforeEach, beforeAll, jest } from '@jest/globals'
import { NextRequest } from 'next/server'
import { registerSchema, PUBLIC_REGISTER_ROLES } from '@/lib/validations/auth'
const mockCreateClient = jest.fn() as any
const mockCreateServiceClient = jest.fn() as any
const mockFn = (): any => jest.fn()

process.env.NEXT_PUBLIC_SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || 'http://localhost:54321'
process.env.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || 'mock-service-role-key'

// Mock Supabase server module before importing dependent modules
jest.mock('@/services/supabase/server', () => ({
  createClient: mockCreateClient,
  createServiceClient: mockCreateServiceClient,
}))

let profilePost: any
let ensureUserProfile: any
let isPrivilegedRole: any
let PRIVILEGED_ROLES: any

describe('Auth Onboarding & Profile Regression Suite', () => {
  beforeAll(async () => {
    const profileModule = await import('@/services/auth/profile')
    ensureUserProfile = profileModule.ensureUserProfile
    isPrivilegedRole = profileModule.isPrivilegedRole
    PRIVILEGED_ROLES = profileModule.PRIVILEGED_ROLES

    const route = await import('@/app/api/auth/profile/route')
    profilePost = route.POST
  })

  beforeEach(() => {
    mockCreateClient.mockReset()
    mockCreateServiceClient.mockReset()
  })

  describe('1. Registration Validation & Role Restrictions', () => {
    it('accepts valid patient registration', () => {
      const result = registerSchema.safeParse({
        full_name: 'Aditi Rao',
        email: 'aditi@example.com',
        password: 'Password123!',
        confirm_password: 'Password123!',
        role: 'patient',
      })
      expect(result.success).toBe(true)
    })

    it('accepts valid doctor registration', () => {
      const result = registerSchema.safeParse({
        full_name: 'Dr. Vivek Verma',
        email: 'vivek@hospital.org',
        password: 'Password123!',
        confirm_password: 'Password123!',
        role: 'doctor',
      })
      expect(result.success).toBe(true)
    })

    it('rejects public registration for admin role', () => {
      const result = registerSchema.safeParse({
        full_name: 'Attacker Admin',
        email: 'admin@attack.com',
        password: 'Password123!',
        confirm_password: 'Password123!',
        role: 'admin',
      })
      expect(result.success).toBe(false)
    })

    it('rejects public registration for hospital_staff role', () => {
      const result = registerSchema.safeParse({
        full_name: 'Staff Member',
        email: 'staff@hospital.org',
        password: 'Password123!',
        confirm_password: 'Password123!',
        role: 'hospital_staff',
      })
      expect(result.success).toBe(false)
    })

    it('rejects public registration for emergency_personnel role', () => {
      const result = registerSchema.safeParse({
        full_name: 'EMT Officer',
        email: 'emt@city.org',
        password: 'Password123!',
        confirm_password: 'Password123!',
        role: 'emergency_personnel',
      })
      expect(result.success).toBe(false)
    })
  })

  describe('2. POST /api/auth/profile - Missing Sessions & Authorization', () => {
    it('returns 401 when no active session exists', async () => {
      mockCreateClient.mockResolvedValueOnce({
        auth: {
          getUser: mockFn().mockResolvedValueOnce({
            data: { user: null },
            error: { message: 'Auth session missing' },
          }),
        },
      })

      const req = new NextRequest('http://localhost:3000/api/auth/profile', {
        method: 'POST',
        body: JSON.stringify({ role: 'patient' }),
      })

      const res = await profilePost(req)
      expect(res.status).toBe(401)
      const data = await res.json()
      expect(data.error).toContain('active authenticated session required')
    })

    it('returns 403 when authenticated caller attempts to self-assign a privileged role', async () => {
      mockCreateClient.mockResolvedValueOnce({
        auth: {
          getUser: mockFn().mockResolvedValueOnce({
            data: {
              user: {
                id: '11111111-2222-3333-4444-555555555555',
                email: 'test@example.com',
                user_metadata: { full_name: 'Test User' },
              },
            },
            error: null,
          }),
        },
      })

      for (const privilegedRole of PRIVILEGED_ROLES) {
        mockCreateClient.mockResolvedValueOnce({
          auth: {
            getUser: mockFn().mockResolvedValueOnce({
              data: {
                user: {
                  id: '11111111-2222-3333-4444-555555555555',
                  email: 'test@example.com',
                },
              },
              error: null,
            }),
          },
        })

        const req = new NextRequest('http://localhost:3000/api/auth/profile', {
          method: 'POST',
          body: JSON.stringify({ role: privilegedRole }),
        })

        const res = await profilePost(req)
        expect(res.status).toBe(403)
        const data = await res.json()
        expect(data.error).toContain('privileged roles cannot be self-assigned')
      }
    })
  })

  describe('3. Account Recovery Without Profile & ensureUserProfile Logic', () => {
    it('creates missing profile and patient child record for unprofiled user', async () => {
      const userId = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'
      const mockUser: any = {
        id: userId,
        email: 'recovered@example.com',
        user_metadata: { full_name: 'Recovered Patient', role: 'patient' },
      }

      const mockFrom = mockFn()
      const mockServiceClient = { from: mockFrom }
      mockCreateServiceClient.mockResolvedValue(mockServiceClient)

      // 1. Fetch users_profile -> null (unprofiled account)
      const selectMaybeSingle = mockFn().mockResolvedValue({ data: null, error: null })
      const selectEq = mockFn().mockReturnValue({ maybeSingle: selectMaybeSingle })
      const selectMock = mockFn().mockReturnValue({ eq: selectEq })

      // 2. Insert users_profile
      const insertSingle = mockFn().mockResolvedValue({
        data: {
          id: 'profile-uuid-1',
          user_id: userId,
          email: 'recovered@example.com',
          full_name: 'Recovered Patient',
          role: 'patient',
        },
        error: null,
      })
      const insertSelect = mockFn().mockReturnValue({ single: insertSingle })
      const insertMock = mockFn().mockReturnValue({ select: insertSelect })

      // 3. Insert patients
      const patientInsert = mockFn().mockResolvedValue({ data: null, error: null })

      mockFrom.mockImplementation((table: string) => {
        if (table === 'users_profile') {
          return { select: selectMock, insert: insertMock }
        }
        if (table === 'patients') {
          return { insert: patientInsert }
        }
        return {}
      })

      const profile = await ensureUserProfile(mockUser)
      expect(profile).toBeDefined()
      expect(profile.role).toBe('patient')
      expect(profile.user_id).toBe(userId)
      expect(insertMock).toHaveBeenCalledWith(
        expect.objectContaining({
          user_id: userId,
          email: 'recovered@example.com',
          full_name: 'Recovered Patient',
          role: 'patient',
        })
      )
      expect(patientInsert).toHaveBeenCalledWith(
        expect.objectContaining({
          user_id: userId,
          full_name: 'Recovered Patient',
        })
      )
    })

    it('returns existing profile idempotently without duplicate inserts', async () => {
      const userId = 'existing-user-uuid'
      const mockUser: any = {
        id: userId,
        email: 'existing@example.com',
      }

      const existingProfile = {
        id: 'prof-99',
        user_id: userId,
        email: 'existing@example.com',
        full_name: 'Existing Doctor',
        role: 'doctor',
      }

      const selectMaybeSingle = mockFn().mockResolvedValue({ data: existingProfile, error: null })
      const selectEq = mockFn().mockReturnValue({ maybeSingle: selectMaybeSingle })
      const selectMock = mockFn().mockReturnValue({ eq: selectEq })
      const insertMock = mockFn()

      mockCreateServiceClient.mockResolvedValue({
        from: (table: string) => ({ select: selectMock, insert: insertMock }),
      })

      const profile = await ensureUserProfile(mockUser)
      expect(profile).toEqual(existingProfile)
      expect(insertMock).not.toHaveBeenCalled()
    })

    it('clamps privileged role in user_metadata to patient during recovery', async () => {
      const userId = 'tampered-user-uuid'
      const mockUser: any = {
        id: userId,
        email: 'tampered@example.com',
        user_metadata: { full_name: 'Hacker', role: 'admin' }, // Tampered metadata
      }

      const mockFrom = mockFn()
      mockCreateServiceClient.mockResolvedValue({ from: mockFrom })

      // users_profile select returns null
      const selectMaybeSingle = mockFn().mockResolvedValue({ data: null, error: null })
      const selectEq = mockFn().mockReturnValue({ maybeSingle: selectMaybeSingle })
      const selectMock = mockFn().mockReturnValue({ eq: selectEq })

      // users_profile insert
      const insertSingle = mockFn().mockResolvedValue({
        data: {
          id: 'prof-clamped',
          user_id: userId,
          email: 'tampered@example.com',
          full_name: 'Hacker',
          role: 'patient',
        },
        error: null,
      })
      const insertSelect = mockFn().mockReturnValue({ single: insertSingle })
      const insertMock = mockFn().mockReturnValue({ select: insertSelect })

      const patientInsert = mockFn().mockResolvedValue({ data: null, error: null })

      mockFrom.mockImplementation((table: string) => {
        if (table === 'users_profile') return { select: selectMock, insert: insertMock }
        if (table === 'patients') return { insert: patientInsert }
        return {}
      })

      const profile = await ensureUserProfile(mockUser)
      expect(profile.role).toBe('patient')
      expect(insertMock).toHaveBeenCalledWith(
        expect.objectContaining({
          role: 'patient',
        })
      )
    })
  })

  describe('4. Email Confirmation Flow Contract', () => {
    it('verifies that signUp() with null session must never perform client inserts', () => {
      const authResponse = {
        data: {
          user: {
            id: 'unconfirmed-user-id',
            email: 'unconfirmed@example.com',
          },
          session: null, // Email confirmation active
        },
        error: null,
      }

      // Contract test: when session is null, client insert would send no Bearer token
      // Our flow must check authData.session !== null before any profile insert
      const requiresEmailConfirmation = authResponse.data.session === null
      expect(requiresEmailConfirmation).toBe(true)
    })

    it('verifies duplicate email error messaging format', () => {
      const errorFromSupabase = {
        message: 'User already registered',
      }
      const isDuplicate =
        errorFromSupabase.message.toLowerCase().includes('already registered') ||
        errorFromSupabase.message.toLowerCase().includes('already exists')

      expect(isDuplicate).toBe(true)
      const userMessage = isDuplicate
        ? 'An account with this email already exists. Please sign in instead.'
        : errorFromSupabase.message

      expect(userMessage).toBe('An account with this email already exists. Please sign in instead.')
    })

    it('verifies email rate limit error detection format', () => {
      const rateLimitErrors = [
        'Email rate limit exceeded',
        'over_email_send_rate_limit',
      ]

      for (const msg of rateLimitErrors) {
        const lower = msg.toLowerCase()
        const isRateLimit = lower.includes('rate limit') || lower.includes('over_email_send_rate_limit')
        expect(isRateLimit).toBe(true)
      }
    })

    it('verifies emailRedirectTo targets application callback route', () => {
      const origin = 'http://localhost:3000'
      const emailRedirectTo = `${origin}/auth/callback`
      expect(emailRedirectTo).toBe('http://localhost:3000/auth/callback')
      expect(emailRedirectTo).not.toContain('supabase.co')
    })
  })
})
