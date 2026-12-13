import { ErrorState, LoadingBlock } from '../../components/common/Feedback';
import { ProfileView } from '../../components/common/ProfileView';
import { TopBar } from '../../components/layout/TopBar';
import { useAuth } from '../../context/AuthContext';
import { useEmployeeProjects } from '../../hooks/queries';
import { employeeApi } from '../../services/endpoints';
import { errorMessage } from '../../services/api';

export default function EmployeeProfilePage() {
  const { user, setUser } = useAuth();
  const projects = useEmployeeProjects();
  if (!user) return null;
  const names = projects.data?.map((p) => p.name).join(', ');
  return (
    <>
      <TopBar index="Profile" title="Your profile" />
      <main className="page-content flex-1 max-w-3xl w-full">
        {projects.isError && <ErrorState message={errorMessage(projects.error)} onRetry={() => projects.refetch()} />}
        {projects.isLoading ? <LoadingBlock /> : (
          <ProfileView
            me={user} tone="employee" noteLabel="About your work" notePlaceholder="What are you focused on?"
            rows={[
              { label: 'Team', value: user.team.name },
              { label: 'Role', value: user.job_title ?? 'Employee' },
              { label: 'Assigned projects', value: projects.data ? `${projects.data.length} (${names || 'none'})` : '—', accent: true },
            ]}
            onSave={(v) => employeeApi.updateProfile(v)} onSaved={setUser}
          />
        )}
      </main>
    </>
  );
}
