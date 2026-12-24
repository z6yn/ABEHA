import { redirect } from 'next/navigation'

// Sidebar target: keeps the item highlighted for every step of a case. The new-case page checks role and demo mode.
export default function EmergencyCasePage() {
  redirect('/emergency/case/new')
}
