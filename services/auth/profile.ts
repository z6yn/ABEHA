import { createServiceClient } from '@/services/supabase/server'
import type { User } from '@supabase/supabase-js'
import type { UserProfile, UserRole } from '@/lib/types/database'
import { PUBLIC_REGISTER_ROLES, type PublicRegisterRole } from '@/lib/validations/auth'

export const PRIVILEGED_ROLES: UserRole[] = ['admin', 'hospital_staff', 'emergency_personnel']

/**
 * Checks if a role is a privileged role that cannot be self-assigned.
 */
export function isPrivilegedRole(role: string): boolean {
  return PRIVILEGED_ROLES.includes(role as UserRole)
}

/**
 * Ensures a users_profile record and associated entity (patients / doctors) exist
 * for a verified authenticated user. Safe against race conditions and missing profiles.
 *
 * Security:
 * - Uses verified user.id from session; client cannot spoof user_id.
 * - Enforces that public self-registration/onboarding CANNOT assign privileged roles.
 */
export async function ensureUserProfile(
  user: User,
  requestedRole?: string
): Promise<UserProfile> {
  if (!user || !user.id || !user.email) {
    throw new Error('Valid authenticated user required for profile setup')
  }

  const supabase = await createServiceClient()

  // 1. Check if profile already exists
  const { data: existingProfile, error: fetchErr } = await supabase
    .from('users_profile')
    .select('*')
    .eq('user_id', user.id)
    .maybeSingle()

  if (fetchErr) {
    console.error('[ensureUserProfile] Error fetching existing profile:', fetchErr.message)
  }

  if (existingProfile) {
    // Also ensure patient/doctor child record exists if previously missed
    if (existingProfile.role === 'patient') {
      const { data: patient } = await supabase
        .from('patients')
        .select('id')
        .eq('user_id', user.id)
        .maybeSingle()

      if (!patient) {
        await supabase.from('patients').insert({
          user_id: user.id,
          full_name: existingProfile.full_name,
          date_of_birth: '1990-01-01',
          gender: 'prefer_not_to_say',
        })
      }
    } else if (existingProfile.role === 'doctor') {
      const { data: doctor } = await supabase
        .from('doctors')
        .select('id')
        .eq('user_id', user.id)
        .maybeSingle()

      if (!doctor) {
        await supabase.from('doctors').insert({
          user_id: user.id,
          full_name: existingProfile.full_name,
        })
      }
    }

    return existingProfile as UserProfile
  }

  // 2. Determine safe role — privileged roles cannot be self-assigned
  const candidateRole = requestedRole ?? user.user_metadata?.role ?? 'patient'
  let safeRole: UserRole = 'patient'

  if (candidateRole === 'doctor') {
    safeRole = 'doctor'
  } else if (isPrivilegedRole(candidateRole)) {
    // If a privileged role was attempted during public onboarding, clamp to patient
    console.warn(
      `[ensureUserProfile] Privileged role attempt '${candidateRole}' for user ${user.id} clamped to 'patient'`
    )
    safeRole = 'patient'
  }

  const fullName =
    user.user_metadata?.full_name?.trim() ||
    user.email.split('@')[0] ||
    'User'

  // 3. Insert users_profile
  const { data: newProfile, error: insertErr } = await supabase
    .from('users_profile')
    .insert({
      user_id: user.id,
      email: user.email,
      full_name: fullName,
      role: safeRole,
    })
    .select()
    .single()

  if (insertErr || !newProfile) {
    throw new Error(`Failed to create users_profile: ${insertErr?.message ?? 'unknown error'}`)
  }

  // 4. Create corresponding role entity record
  if (safeRole === 'patient') {
    await supabase.from('patients').insert({
      user_id: user.id,
      full_name: fullName,
      date_of_birth: '1990-01-01',
      gender: 'prefer_not_to_say',
    })
  } else if (safeRole === 'doctor') {
    await supabase.from('doctors').insert({
      user_id: user.id,
      full_name: fullName,
    })
  }

  return newProfile as UserProfile
}
