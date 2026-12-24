/**
 * @jest-environment jsdom
 */

import React from 'react';
import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { BreakGlassRequestForm } from '@/components/emergency/BreakGlassRequestForm';
import { ActiveEmergencySessionBanner } from '@/components/emergency/ActiveEmergencySessionBanner';
import { SupervisoryApprovalQueue } from '@/components/emergency/SupervisoryApprovalQueue';
import { EmergencyRecordsViewer } from '@/components/emergency/EmergencyRecordsViewer';
import { DEMO_PATIENTS, DEMO_HOSPITALS } from '@/services/emergency/demo-data';
import { type EmergencySessionDTO } from '@/services/emergency/client-api';

describe('Interactive Emergency Dashboard Components', () => {
  const sampleSession: EmergencySessionDTO = {
    id: '550e8400-e29b-41d4-a716-446655440001',
    patient_id: DEMO_PATIENTS[0].id,
    hospital_id: DEMO_HOSPITALS[0].id,
    requester_id: 'doctor-user-1',
    reason: 'Unconscious polytrauma victim requiring urgent exploratory laparotomy and blood transfusion compatibility',
    status: 'active',
    access_type: 'emergency',
    allowed_record_types: ['discharge_summary', 'radiology'],
    created_at: new Date(Date.now() - 30 * 60 * 1000).toISOString(),
    approved_at: new Date(Date.now() - 25 * 60 * 1000).toISOString(),
    expires_at: new Date(Date.now() + 3.5 * 3600 * 1000).toISOString(),
    closed_at: null,
    patients: { full_name: 'Rahul Sharma (Synthetic Persona)' },
    hospitals: { name: 'Apollo Level-1 Trauma Center (Synthetic Demo)' },
  };

  describe('BreakGlassRequestForm', () => {
    it('renders form elements and character counter', () => {
      render(
        <BreakGlassRequestForm
          patients={DEMO_PATIENTS}
          hospitals={DEMO_HOSPITALS}
          currentUserId="doctor-user-1"
          currentUserRole="doctor"
          userHospitalId={DEMO_HOSPITALS[0].id}
        />
      );

      expect(screen.getByTestId('break-glass-request-card')).toBeTruthy();
      expect(screen.getByText('Break-Glass Access Request')).toBeTruthy();
      expect(screen.getByTestId('char-count').textContent).toContain('0 / 500 (min 20)');

      // Submit button is disabled when justification is empty
      const submitBtn = screen.getByTestId('submit-break-glass-btn') as HTMLButtonElement;
      expect(submitBtn.disabled).toBe(true);
    });

    it('enables submit button only when justification has at least 20 chars and record scope is selected', () => {
      render(
        <BreakGlassRequestForm
          patients={DEMO_PATIENTS}
          hospitals={DEMO_HOSPITALS}
          currentUserId="doctor-user-1"
          currentUserRole="doctor"
          userHospitalId={DEMO_HOSPITALS[0].id}
        />
      );

      const textarea = screen.getByTestId('clinical-justification-input');
      const submitBtn = screen.getByTestId('submit-break-glass-btn') as HTMLButtonElement;

      // Type 10 chars (too short)
      fireEvent.change(textarea, { target: { value: 'Too short.' } });
      expect(submitBtn.disabled).toBe(true);

      // Type 35 chars (sufficient)
      fireEvent.change(textarea, {
        target: {
          value: 'Level-1 motor vehicle trauma patient arrived unconscious.',
        },
      });
      expect(submitBtn.disabled).toBe(false);

      // Clear all record types -> button should be disabled
      const clearAllBtn = screen.getByText('Clear All');
      fireEvent.click(clearAllBtn);
      expect(submitBtn.disabled).toBe(true);

      // Select All -> button re-enabled
      const selectAllBtn = screen.getByText('Select All');
      fireEvent.click(selectAllBtn);
      expect(submitBtn.disabled).toBe(false);
    });

    it('displays feature gate inactive banner and disables inputs when gate is closed', () => {
      render(
        <BreakGlassRequestForm
          patients={DEMO_PATIENTS}
          hospitals={DEMO_HOSPITALS}
          currentUserId="doctor-user-1"
          currentUserRole="doctor"
          isFeatureGated={true}
          isDemoMode={false}
        />
      );

      expect(screen.getByTestId('emergency-workflow-unavailable-banner')).toBeTruthy();
      expect(screen.getByText(/Emergency Workflow Unavailable/)).toBeTruthy();

      const submitBtn = screen.getByTestId('submit-break-glass-btn') as HTMLButtonElement;
      expect(submitBtn.disabled).toBe(true);
    });

    it('allows submission in synthetic demo mode even if backend feature gate is active', () => {
      const onSuccessMock = jest.fn();

      render(
        <BreakGlassRequestForm
          patients={DEMO_PATIENTS}
          hospitals={DEMO_HOSPITALS}
          currentUserId="doctor-user-1"
          currentUserRole="doctor"
          isFeatureGated={true}
          isDemoMode={true}
          onSuccess={onSuccessMock}
        />
      );

      // Feature gate banner hidden in demo mode
      expect(screen.queryByTestId('emergency-workflow-unavailable-banner')).toBeNull();
      expect(screen.getByText('SYNTHETIC DEMO')).toBeTruthy();

      const textarea = screen.getByTestId('clinical-justification-input');
      fireEvent.change(textarea, {
        target: {
          value: 'Unconscious polytrauma casualty transfer requiring urgent vitals and allergy records.',
        },
      });

      const submitBtn = screen.getByTestId('submit-break-glass-btn') as HTMLButtonElement;
      expect(submitBtn.disabled).toBe(false);
    });
  });

  describe('ActiveEmergencySessionBanner', () => {
    it('renders active status, patient name, hospital, and timer', () => {
      render(
        <ActiveEmergencySessionBanner
          session={sampleSession}
          currentUserId="doctor-user-1"
          currentUserRole="doctor"
        />
      );

      expect(screen.getByTestId('active-emergency-session-banner')).toBeTruthy();
      expect(screen.getByText(/Active Break-Glass Emergency Session/i)).toBeTruthy();
      expect(screen.getByText('Rahul Sharma (Synthetic Persona)')).toBeTruthy();
      expect(screen.getByText('Apollo Level-1 Trauma Center (Synthetic Demo)')).toBeTruthy();
      expect(screen.getByTestId('session-countdown-timer')).toBeTruthy();
    });

    it('shows terminate button for authorized session holder and opens dialog', () => {
      render(
        <ActiveEmergencySessionBanner
          session={sampleSession}
          currentUserId="doctor-user-1" // matching requester_id
          currentUserRole="doctor"
        />
      );

      const terminateBtn = screen.getByTestId('terminate-session-btn');
      expect(terminateBtn).toBeTruthy();

      fireEvent.click(terminateBtn);
      expect(screen.getByText('Terminate Emergency Session')).toBeTruthy();
      expect(screen.getByText('Confirm Immediate Closure')).toBeTruthy();
    });

    it('hides terminate button when caller is not the session holder, approver, or admin', () => {
      render(
        <ActiveEmergencySessionBanner
          session={sampleSession}
          currentUserId="unrelated-user-999"
          currentUserRole="doctor"
        />
      );

      expect(screen.queryByTestId('terminate-session-btn')).toBeNull();
    });
  });

  describe('SupervisoryApprovalQueue', () => {
    const pendingSession: EmergencySessionDTO = {
      ...sampleSession,
      id: 'pending-req-001',
      status: 'pending',
      requester_id: 'requester-doctor-uid',
      approved_by: null,
      approved_at: null,
      expires_at: null,
    };

    it('renders empty queue when no requests pending', () => {
      render(
        <SupervisoryApprovalQueue
          pendingRequests={[]}
          currentUserId="supervisor-1"
          currentUserRole="hospital_staff"
        />
      );

      expect(screen.getByTestId('empty-approval-queue')).toBeTruthy();
      expect(screen.getByText('No Pending Emergency Approvals')).toBeTruthy();
    });

    it('enforces two-person rule in UI: disables approval button for the requester', () => {
      render(
        <SupervisoryApprovalQueue
          pendingRequests={[pendingSession]}
          currentUserId="requester-doctor-uid" // SAME user as requester
          currentUserRole="doctor"
          userHospitalId={DEMO_HOSPITALS[0].id}
        />
      );

      expect(screen.getByText('Self-approval prohibited (Two-person authorization rule).')).toBeTruthy();

      const approveBtn = screen.getByTestId('approve-req-btn-pending-req-001') as HTMLButtonElement;
      expect(approveBtn.disabled).toBe(true);
    });

    it('enforces facility check: disables approval button if supervisor facility does not match', () => {
      render(
        <SupervisoryApprovalQueue
          pendingRequests={[pendingSession]}
          currentUserId="supervisor-other-hosp"
          currentUserRole="doctor"
          userHospitalId="other-hospital-id-999" // MISMATCH
        />
      );

      expect(screen.getByText('Supervisor facility does not match target facility.')).toBeTruthy();

      const approveBtn = screen.getByTestId('approve-req-btn-pending-req-001') as HTMLButtonElement;
      expect(approveBtn.disabled).toBe(true);
    });

    it('enables approval button for independent supervisor from matching facility and opens dialog', () => {
      render(
        <SupervisoryApprovalQueue
          pendingRequests={[pendingSession]}
          currentUserId="supervisor-doctor-2" // DIFFERENT user
          currentUserRole="doctor"
          userHospitalId={DEMO_HOSPITALS[0].id} // MATCHING facility
        />
      );

      expect(screen.getByText('Eligible for supervisory authorization.')).toBeTruthy();

      const approveBtn = screen.getByTestId('approve-req-btn-pending-req-001') as HTMLButtonElement;
      expect(approveBtn.disabled).toBe(false);

      fireEvent.click(approveBtn);
      expect(screen.getByText('Two-Person Supervisory Authorization')).toBeTruthy();
      expect(screen.getByTestId('approval-rationale-input')).toBeTruthy();
    });
  });

  describe('EmergencyRecordsViewer (Data Protection & Safe Metadata)', () => {
    it('renders scoped medical records in synthetic demo mode and omits IPFS CIDs and raw keys', async () => {
      render(
        <EmergencyRecordsViewer
          session={sampleSession}
          isDemoMode={true}
        />
      );

      await waitFor(() => {
        expect(screen.getByTestId('emergency-records-viewer')).toBeTruthy();
      });

      // Renders safe clinical metadata
      expect(screen.getByText('Pre-operative Brain MRI & Contrast Angiography')).toBeTruthy();

      // Does NOT contain raw encryption_key_ref or ipfs_cid anywhere in the document
      expect(screen.queryByText(/encryption_key_ref/i)).toBeNull();
      expect(screen.queryByText(/ipfs_cid/i)).toBeNull();
      expect(screen.queryByText(/bafy/i)).toBeNull();
    });

    it('clicking inspect record simulates access logging', async () => {
      render(
        <EmergencyRecordsViewer
          session={sampleSession}
          isDemoMode={true}
        />
      );

      await waitFor(() => {
        expect(screen.getByTestId('emergency-records-viewer')).toBeTruthy();
      });

      const inspectBtn = screen.getAllByRole('button', { name: /Log Audit & Inspect/i })[0];
      fireEvent.click(inspectBtn);

      await waitFor(() => {
        expect(screen.getByText(/Access Logged/i)).toBeTruthy();
      });
    });
  });
});
