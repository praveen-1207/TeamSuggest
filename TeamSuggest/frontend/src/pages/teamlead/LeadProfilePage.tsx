import { ErrorState, LoadingBlock } from '../../components/common/Feedback';
import { ProfileView } from '../../components/common/ProfileView';
import { TopBar } from '../../components/layout/TopBar';
import { useAuth } from '../../context/AuthContext';
import { useLeadProjects } from '../../hooks/queries';
import { errorMessage } from '../../services/api';
import { leadApi } from '../../services/endpoints';
import { pad2 } from '../../utils/format';

export default function LeadProfilePage() {
  const { user, setUser } = useAuth();
  const projects = useLeadProjects();
  if (!user) return null;
  return (
    <>
      <TopBar index="04 // PROFILE" title="TEAM LEAD RECORD" />
      <main className="flex-1 p-6 md:p-8 max-w-3xl w-full flex flex-col gap-6">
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
    </>
  );
}
