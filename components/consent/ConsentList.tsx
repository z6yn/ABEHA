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
        text: 'Request approved. The requester can now open this record until the consent expires.',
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
        text: 'Request rejected. No access was given.',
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
        <TabsList aria-label="Consent requests by status">
          <TabsTrigger value="pending" className="gap-1.5">
            <Clock className="h-3.5 w-3.5" />
            <span>Pending</span>
            {pendingRequests.length > 0 && (
              <span className="rounded-full bg-warning-100 px-1.5 text-2xs font-semibold leading-4 text-warning-700">
                {pendingRequests.length}
              </span>
            )}
          </TabsTrigger>
          <TabsTrigger value="active" className="gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>Active</span>
            {activeApproved.length > 0 && (
              <span className="rounded-full bg-success-100 px-1.5 text-2xs font-semibold leading-4 text-success-700">
                {activeApproved.length}
              </span>
            )}
          </TabsTrigger>
          <TabsTrigger value="history" className="gap-1.5">
            <History className="h-3.5 w-3.5" />
            <span>History</span>
          </TabsTrigger>
        </TabsList>

        {/* Tab 1: Pending Requests */}
        <TabsContent value="pending" className="mt-4 space-y-4">
          {pendingRequests.length === 0 ? (
            <EmptyState
              icon={<ShieldCheck className="h-6 w-6" />}
              title="No pending requests"
              description={
                isPatient
                  ? "Nothing needs your decision. New requests from doctors will appear here."
                  : "None of your requests are waiting for a patient decision."
              }
            />
          ) : (
            <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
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
              title="No active consents"
              description={isPatient ? "Nobody currently has access to your records through consent." : "No patient has an approved consent with you right now."}
            />
          ) : (
            <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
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
              title="No history yet"
              description="Rejected, revoked and expired requests will be listed here."
            />
          ) : (
            <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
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
