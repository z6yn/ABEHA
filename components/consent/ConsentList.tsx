'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import { Alert } from '@/components/shared/Alert'
import { EmptyState } from '@/components/shared/EmptyState'
import {
  ConsentRequestCard,
  type EnrichedConsentRequest,
} from '@/components/consent/ConsentRequestCard'
import { ShieldCheck, Clock, History, ShieldAlert } from 'lucide-react'

interface ConsentListProps {
  initialRequests: EnrichedConsentRequest[]
  isPatient?: boolean
}

export function ConsentList({ initialRequests, isPatient = true }: ConsentListProps) {
  const router = useRouter()
  const [requests, setRequests] = useState<EnrichedConsentRequest[]>(initialRequests)
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  // Categorize requests
  const pendingRequests = requests.filter(
    (r) => r.status === 'pending' && (!r.expires_at || new Date(r.expires_at) >= new Date())
  )

  const activeApproved = requests.filter((r) => r.status === 'approved')

  const historicalRequests = requests.filter(
    (r) =>
      r.status === 'rejected' ||
      r.status === 'revoked' ||
      r.status === 'expired' ||
      (r.status === 'pending' && r.expires_at && new Date(r.expires_at) < new Date())
  )

  // Handle Approve Action
  const handleApprove = async (id: string) => {
    setMessage(null)
    try {
      const response = await fetch(`/api/consent/requests/${id}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      })

      const resData = await response.json()
      if (!response.ok) {
        throw new Error(resData.error || 'Failed to approve request')
      }

      // Update local state
      setRequests((prev) =>
        prev.map((item) =>
          item.id === id
            ? { ...item, status: 'approved', responded_at: new Date().toISOString() }
            : item
        )
      )

      setMessage({
        type: 'success',
        text: 'Access request approved. The healthcare provider has been granted temporary access.',
      })
      router.refresh()
    } catch (err: unknown) {
      setMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'An unexpected error occurred while approving request.',
      })
    }
  }

  // Handle Reject Action
  const handleReject = async (id: string, reason?: string) => {
    setMessage(null)
    try {
      const response = await fetch(`/api/consent/requests/${id}/reject`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason }),
      })

      const resData = await response.json()
      if (!response.ok) {
        throw new Error(resData.error || 'Failed to reject request')
      }

      // Update local state
      setRequests((prev) =>
        prev.map((item) =>
          item.id === id
            ? { ...item, status: 'rejected', responded_at: new Date().toISOString() }
            : item
        )
      )

      setMessage({
        type: 'success',
        text: 'Access request was successfully rejected.',
      })
      router.refresh()
    } catch (err: unknown) {
      setMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'An unexpected error occurred while rejecting request.',
      })
    }
  }

  return (
    <div className="space-y-6">
      {message && (
        <Alert
          variant={message.type === 'success' ? 'success' : 'error'}
          message={message.text}
        />
      )}

      <Tabs defaultValue="pending" className="w-full">
        <TabsList className="grid w-full grid-cols-3 max-w-md">
          <TabsTrigger value="pending" className="flex items-center gap-1.5 text-xs sm:text-sm">
            <Clock className="h-3.5 w-3.5" />
            <span>Pending</span>
            {pendingRequests.length > 0 && (
              <span className="ml-1 rounded-full bg-amber-500/20 px-1.5 py-0.2 text-xs font-semibold text-amber-700 dark:text-amber-300">
                {pendingRequests.length}
              </span>
            )}
          </TabsTrigger>
          <TabsTrigger value="active" className="flex items-center gap-1.5 text-xs sm:text-sm">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>Active</span>
            {activeApproved.length > 0 && (
              <span className="ml-1 rounded-full bg-emerald-500/20 px-1.5 py-0.2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                {activeApproved.length}
              </span>
            )}
          </TabsTrigger>
          <TabsTrigger value="history" className="flex items-center gap-1.5 text-xs sm:text-sm">
            <History className="h-3.5 w-3.5" />
            <span>History</span>
          </TabsTrigger>
        </TabsList>

        {/* Tab 1: Pending Requests */}
        <TabsContent value="pending" className="mt-4 space-y-4">
          {pendingRequests.length === 0 ? (
            <EmptyState
              icon={<ShieldCheck className="h-6 w-6" />}
              title="No Pending Requests"
              description={
                isPatient
                  ? "You have no outstanding consent requests from doctors or hospital staff."
                  : "No pending requests awaiting patient approval."
              }
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {pendingRequests.map((request) => (
                <ConsentRequestCard
                  key={request.id}
                  request={request}
                  onApprove={isPatient ? handleApprove : undefined}
                  onReject={isPatient ? handleReject : undefined}
                  showActions={isPatient}
                />
              ))}
            </div>
          )}
        </TabsContent>

        {/* Tab 2: Active Consents */}
        <TabsContent value="active" className="mt-4 space-y-4">
          {activeApproved.length === 0 ? (
            <EmptyState
              icon={<ShieldAlert className="h-6 w-6" />}
              title="No Active Consents"
              description="There are currently no active consents granted."
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {activeApproved.map((request) => (
                <ConsentRequestCard
                  key={request.id}
                  request={request}
                  showActions={false}
                />
              ))}
            </div>
          )}
        </TabsContent>

        {/* Tab 3: History */}
        <TabsContent value="history" className="mt-4 space-y-4">
          {historicalRequests.length === 0 ? (
            <EmptyState
              icon={<History className="h-6 w-6" />}
              title="No History"
              description="No past consent decisions recorded."
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {historicalRequests.map((request) => (
                <ConsentRequestCard
                  key={request.id}
                  request={request}
                  showActions={false}
                />
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>
    </div>
  )
}
