// Plain constants, kept out of the client module so server components receive real values.
import type { RiskCategory } from '@/lib/emergency-workflow'

export const CATEGORY_BAR: Record<RiskCategory, string> = {
  critical: 'bg-emergency-500', high: 'bg-emergency-500', moderate: 'bg-warning-500', low: 'bg-success-500' }
export const CATEGORY_TEXT: Record<RiskCategory, string> = {
  critical: 'text-emergency-600', high: 'text-emergency-600', moderate: 'text-warning-600', low: 'text-success-600' }
