import { useState } from 'react';
import { Alert, ErrorState, LoadingBlock } from '../../components/common/Feedback';
import { Dialog } from '../../components/common/Dialog';
import { Button } from '../../components/common/Button';
import { ProfileView } from '../../components/common/ProfileView';
import { TopBar } from '../../components/layout/TopBar';
import { useAuth } from '../../context/AuthContext';
import { useGenerateLeadJoiningCode, useLeadJoiningCode, useLeadProjects, useRevokeLeadJoiningCode } from '../../hooks/queries';
import { errorMessage } from '../../services/api';
import { leadApi } from '../../services/endpoints';
import { pad2 } from '../../utils/format';

type ConfirmAction = 'regenerate' | 'revoke' | null;

export default function LeadProfilePage() {
  const { user, setUser } = useAuth();
  const projects = useLeadProjects();
  const joiningCode = useLeadJoiningCode();
  const generateCode = useGenerateLeadJoiningCode();
  const revokeCode = useRevokeLeadJoiningCode();
  const [confirmAction, setConfirmAction] = useState<ConfirmAction>(null);
  const [notice, setNotice] = useState('');
  const [actionError, setActionError] = useState('');
  if (!user) return null;

  const inviteUrl = joiningCode.data?.code
    ? `${window.location.origin}/login?join=${encodeURIComponent(joiningCode.data.code)}`
    : '';

  async function copy(value: string, success: string) {
    try {
      await navigator.clipboard.writeText(value);
      setNotice(success);
      setActionError('');
    } catch {
      setActionError('Clipboard access failed. Please copy the text manually.');
      setNotice('');
    }
  }

  async function shareInvite() {
    if (!inviteUrl) return;
    if (navigator.share) {
      try {
        await navigator.share({ title: 'TeamSuggest team invitation', url: inviteUrl });
        setNotice('Invite link shared.');
        setActionError('');
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
      }
    }
    await copy(inviteUrl, 'Invite link copied.');
  }

  async function confirmActionRequest() {
    setNotice('');
    setActionError('');
    try {
      if (confirmAction === 'regenerate') {
        await generateCode.mutateAsync();
        setNotice('A new team joining code is active. The previous code has been revoked.');
      } else if (confirmAction === 'revoke') {
        await revokeCode.mutateAsync();
        setNotice('The joining code has been revoked. Existing team members are unchanged.');
      }
      setConfirmAction(null);
    } catch (error) {
      setActionError(errorMessage(error, 'Unable to update the team joining code.'));
    }
  }

  const codeBusy = generateCode.isPending || revokeCode.isPending;
  return (
    <>
      <TopBar index="04 // SETTINGS" title="TEAM LEAD SETTINGS" />
      <main className="flex-1 p-6 md:p-8 max-w-3xl w-full flex flex-col gap-6">
        <section className="border border-ink bg-surface-container-lowest rounded-lg p-6 flex flex-col gap-5">
          <header className="border-b border-rule-gray pb-3 flex items-start justify-between gap-4">
            <div>
              <span className="font-label text-label-sm text-olive-ink uppercase">TEAM SETTINGS</span>
              <h2 className="font-headline text-headline-md text-ink">Team Joining Code</h2>
            </div>
            {joiningCode.data && (
              <span className={`font-label text-label-sm uppercase ${joiningCode.data.is_active ? 'text-olive-ink' : 'text-secondary'}`}>
                {joiningCode.data.is_active ? 'ACTIVE' : 'INACTIVE'}
              </span>
            )}
          </header>

          {notice && <Alert tone="success">{notice}</Alert>}
          {actionError && <Alert tone="error">{actionError}</Alert>}
          {joiningCode.isLoading && <LoadingBlock label="LOADING JOINING CODE" />}
          {joiningCode.isError && <ErrorState message={errorMessage(joiningCode.error)} onRetry={() => joiningCode.refetch()} />}

          {joiningCode.data && (
            <>
              {joiningCode.data.code ? (
                <div className="border border-ink rounded-md p-4 text-center font-label text-headline-md tracking-widest break-all">
                  {joiningCode.data.code}
                </div>
              ) : (
                <Alert tone="info">
                  {joiningCode.data.is_active
                    ? 'This code predates secure code recovery and cannot be displayed. Regenerate it to create a new shareable code.'
                    : 'No active joining code. Generate one to invite employees.'}
                </Alert>
              )}
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-body-sm">
                <div>
                  <dt className="font-label text-label-sm text-on-surface-variant uppercase">Created</dt>
                  <dd className="text-ink">{joiningCode.data.created_at ? new Date(joiningCode.data.created_at).toLocaleString() : '—'}</dd>
                </div>
                <div>
                  <dt className="font-label text-label-sm text-on-surface-variant uppercase">Expires</dt>
                  <dd className="text-ink">{joiningCode.data.expires_at ? new Date(joiningCode.data.expires_at).toLocaleString() : 'Never'}</dd>
                </div>
              </dl>
              <div className="flex flex-wrap gap-3">
                <Button variant="outline" disabled={!joiningCode.data.code} onClick={() => joiningCode.data?.code && copy(joiningCode.data.code, 'Joining code copied.')}>
                  Copy Code
                </Button>
                <Button variant="outline" disabled={!joiningCode.data.code} onClick={shareInvite}>
                  Share Invite Link
                </Button>
                <Button variant="primary" disabled={codeBusy} onClick={() => setConfirmAction('regenerate')}>
                  Regenerate Code
                </Button>
                <Button variant="danger" disabled={codeBusy || !joiningCode.data.is_active} onClick={() => setConfirmAction('revoke')}>
                  Revoke Code
                </Button>
              </div>
            </>
          )}
        </section>

        {projects.isError && <ErrorState message={errorMessage(projects.error)} onRetry={() => projects.refetch()} />}
        {projects.isLoading ? <LoadingBlock /> : (
          <ProfileView
            me={user} tone="lead" noteLabel="Review Cadence Note" notePlaceholder="e.g. Daily triage at 10:00"
            rows={[
              { label: 'Lead ID', value: user.employee_code, mono: true },
              { label: 'Team', value: `${user.team.name} (InnovateTech)` },
              { label: 'Role', value: 'Team Lead (Suggestion Approver)' },
              { label: 'Project Scope', value: projects.data ? `${pad2(projects.data.length)} (${projects.data.map((p) => p.name).join(', ')})` : '—', mono: true, accent: true },
            ]}
            onSave={(v) => leadApi.updateProfile(v)} onSaved={setUser}
          />
        )}
      </main>
      <Dialog
        open={confirmAction !== null}
        onClose={() => setConfirmAction(null)}
        title={confirmAction === 'regenerate' ? 'Regenerate team code?' : 'Revoke team code?'}
        eyebrow="CONFIRM ACTION"
        footer={
          <>
            <Button variant="outline" onClick={() => setConfirmAction(null)}>Cancel</Button>
            <Button variant={confirmAction === 'revoke' ? 'danger' : 'primary'} disabled={codeBusy} onClick={confirmActionRequest}>
              {codeBusy ? 'Working…' : confirmAction === 'regenerate' ? 'Regenerate Code' : 'Revoke Code'}
            </Button>
          </>
        }
      >
        <p className="font-body text-body-md text-on-surface-variant">
          {confirmAction === 'regenerate'
            ? 'The current code will stop working for new registrations. Existing employees will remain on this team.'
            : 'Employees will no longer be able to join using the active code. Existing employees will remain on this team.'}
        </p>
      </Dialog>
    </>
  );
}
