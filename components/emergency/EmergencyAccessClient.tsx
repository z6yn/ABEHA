'use client';

import React, { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  ShieldAlert,
  AlertTriangle,
  Sparkles,
  Info,
  CheckCircle2,
  FileText,
} from 'lucide-react';
import { BreakGlassRequestForm, type BreakGlassPatientOption, type BreakGlassHospitalOption } from './BreakGlassRequestForm';
import { ActiveEmergencySessionBanner } from './ActiveEmergencySessionBanner';
import { SupervisoryApprovalQueue } from './SupervisoryApprovalQueue';
import { EmergencyRecordsViewer } from './EmergencyRecordsViewer';
import { type EmergencySessionDTO } from '@/services/emergency/client-api';
import { demoStore, isSyntheticDemoAllowed } from '@/services/emergency/demo-data';

interface EmergencyAccessClientProps {
  initialSessions: EmergencySessionDTO[];
  patients: BreakGlassPatientOption[];
  hospitals: BreakGlassHospitalOption[];
  currentUserId: string;
  currentUserRole: string;
  userHospitalId?: string | null;
  isBackendFeatureGated: boolean;
}

export function EmergencyAccessClient({
  initialSessions,
  patients,
  hospitals,
  currentUserId,
  currentUserRole,
  userHospitalId,
  isBackendFeatureGated,
}: EmergencyAccessClientProps) {
  const allowDemo = isSyntheticDemoAllowed();
  const [isDemoMode, setIsDemoMode] = useState<boolean>(allowDemo && isBackendFeatureGated);
  const [sessions, setSessions] = useState<EmergencySessionDTO[]>(
    allowDemo && isBackendFeatureGated ? demoStore.getSessions() : initialSessions
  );
  const [selectedViewingSession, setSelectedViewingSession] = useState<EmergencySessionDTO | null>(null);
  const [activeTab, setActiveTab] = useState<string>('request');

  const toggleDemoMode = () => {
    if (!allowDemo) return;
    const nextMode = !isDemoMode;
    setIsDemoMode(nextMode);
    if (nextMode) {
      setSessions(demoStore.getSessions());
    } else {
      setSessions(initialSessions);
    }
    setSelectedViewingSession(null);
  };

  const handleSessionClosed = (closedId: string) => {
    setSessions((prev) =>
      prev.map((s) => (s.id === closedId ? { ...s, status: 'expired', closed_at: new Date().toISOString() } : s))
    );
    if (selectedViewingSession?.id === closedId) {
      setSelectedViewingSession(null);
    }
  };

  const handleRequestCreated = (_newSession?: unknown) => {
    if (isDemoMode) {
      setSessions(demoStore.getSessions());
      setActiveTab('approvals');
    } else {
      // In live mode, request is pending
      alert('Break-glass emergency request submitted successfully. It is now queued for supervisory approval.');
    }
  };

  const handleRequestApproved = (_approvedSession?: unknown) => {
    if (isDemoMode) {
      setSessions(demoStore.getSessions());
      setActiveTab('active');
    }
  };

  const activeSessions = sessions.filter(
    (s) => (s.status === 'active' || s.status === 'approved') && !s.closed_at
  );
  const pendingRequests = sessions.filter((s) => s.status === 'pending');

  return (
    <div className="space-y-6">
      {/* Dev Mode Banner with Synthetic Demo Toggle */}
      {allowDemo && (
        <div className="rounded-lg border border-border bg-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-500/10 text-brand-500 shrink-0 mt-0.5">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-foreground">
                  Interactive Academic Demonstration Mode
                </span>
                <Badge
                  variant={isDemoMode ? 'default' : 'outline'}
                  className="text-2xs uppercase font-mono"
                >
                  {isDemoMode ? 'Demo Active' : 'Live / Staging'}
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed max-w-xl">
                Simulate the complete break-glass emergency lifecycle (Intake → Supervisory Two-Person Approval → Scoped Record Retrieval → Session Closure) in memory without modifying database state or remote Supabase.
              </p>
            </div>
          </div>

          <Button
            type="button"
            size="sm"
            variant={isDemoMode ? 'outline' : 'default'}
            onClick={toggleDemoMode}
            className="text-xs shrink-0 gap-1.5"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {isDemoMode ? 'Switch to Staging Mode' : 'Enable Synthetic Demo Mode'}
          </Button>
        </div>
      )}

      {/* Feature Gate Warning when in Live Mode and Gated */}
      {isBackendFeatureGated && !isDemoMode && (
        <div
          data-testid="feature-gated-alert"
          className="rounded-lg border border-warning-200 bg-warning-50 p-4 text-xs text-foreground space-y-1.5"
        >
          <div className="flex items-center gap-2 font-semibold text-warning-600">
            <AlertTriangle className="h-4 w-4" />
            Live Emergency Access Workflow Inactive (Fail-Closed)
          </div>
          <p className="text-muted-foreground leading-relaxed">
            Database migration <code className="font-mono text-foreground font-semibold">004_emergency_access_workflow.sql</code> has not yet been applied to the PostgreSQL database.
            To protect patient safety and prevent un-audited access, all live break-glass requests are safely disabled.
            {allowDemo && ' You can switch to Synthetic Demo Mode above to test the interactive dashboard.'}
          </p>
        </div>
      )}

      {/* Active Session Banners */}
      {activeSessions.length > 0 && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-emergency-500" />
              Active Break-Glass Sessions ({activeSessions.length})
            </h3>
            <Badge variant="emergency" className="text-2xs">
              TEMPORARY OVERRIDE
            </Badge>
          </div>

          {activeSessions.map((session) => (
            <ActiveEmergencySessionBanner
              key={session.id}
              session={session}
              currentUserId={currentUserId}
              currentUserRole={currentUserRole}
              isDemoMode={isDemoMode}
              onSessionClosed={handleSessionClosed}
              onViewRecords={(s) => setSelectedViewingSession(s)}
            />
          ))}
        </div>
      )}

      {/* Expanded Scoped Records Viewer when requested */}
      {selectedViewingSession && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-semibold text-foreground flex items-center gap-1.5">
              <FileText className="h-4 w-4 text-brand-500" />
              Viewing Records for Session {selectedViewingSession.id.slice(0, 8)}...
            </h4>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setSelectedViewingSession(null)}
              className="text-xs h-7 text-muted-foreground"
            >
              Close Viewer
            </Button>
          </div>
          <EmergencyRecordsViewer session={selectedViewingSession} isDemoMode={isDemoMode} />
        </div>
      )}

      {/* Tabs: Request Form & Supervisory Queue */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <TabsList className="grid w-full grid-cols-2 max-w-md">
          <TabsTrigger value="request" className="text-xs gap-1.5">
            <ShieldAlert className="h-3.5 w-3.5" />
            Request Emergency Access
          </TabsTrigger>
          <TabsTrigger value="approvals" className="text-xs gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5" />
            Supervisory Queue ({pendingRequests.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="request">
          <BreakGlassRequestForm
            patients={patients}
            hospitals={hospitals}
            currentUserId={currentUserId}
            currentUserRole={currentUserRole}
            userHospitalId={userHospitalId}
            isFeatureGated={isBackendFeatureGated}
            isDemoMode={isDemoMode}
            onSuccess={handleRequestCreated}
          />
        </TabsContent>

        <TabsContent value="approvals" className="space-y-3">
          <div className="rounded-lg bg-muted/40 p-3 text-xs text-muted-foreground flex items-start gap-2 border border-border">
            <Info className="h-4 w-4 text-brand-500 shrink-0 mt-0.5" />
            <p>
              Under ABDM-inspired break-glass emergency governance, access requires multi-party authorization.
              A supervisory clinician or staff member from the target facility must independently verify the emergency.
              The requesting clinician is strictly prevented from self-approving.
            </p>
          </div>

          <SupervisoryApprovalQueue
            pendingRequests={pendingRequests}
            currentUserId={currentUserId}
            currentUserRole={currentUserRole}
            userHospitalId={userHospitalId}
            isFeatureGated={isBackendFeatureGated}
            isDemoMode={isDemoMode}
            onRequestApproved={handleRequestApproved}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
