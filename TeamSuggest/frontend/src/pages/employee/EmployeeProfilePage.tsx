import { ErrorState, LoadingBlock } from '../../components/common/Feedback';
import { ProfileView } from '../../components/common/ProfileView';
import { TopBar } from '../../components/layout/TopBar';
import { useAuth } from '../../context/AuthContext';
import { useEmployeeProjects } from '../../hooks/queries';
import { employeeApi } from '../../services/endpoints';
import { errorMessage } from '../../services/api';
import { pad2 } from '../../utils/format';

export default function EmployeeProfilePage() {
  const { user, setUser } = useAuth();
  const projects = useEmployeeProjects();
  if (!user) return null;
  const names = projects.data?.map((p) => p.name).join(', ');
  return (
    <>
      <TopBar index="03 // PROFILE" title="EMPLOYEE RECORD" />
      <main className="flex-1 p-6 md:p-8 max-w-3xl w-full flex flex-col gap-6">
        {projects.isError && <ErrorState message={errorMessage(projects.error)} onRetry={() => projects.refetch()} />}
        {projects.isLoading ? <LoadingBlock /> : (
          <ProfileView
            me={user} tone="employee" noteLabel="Engineering Focus" notePlaceholder="e.g. Checkout accessibility"
            rows={[
              { label: 'Employee ID', value: user.employee_code, mono: true },
              { label: 'Team', value: `${user.team.name} (InnovateTech)` },
              { label: 'Role', value: `${user.job_title ?? 'Employee'} (Individual Contributor)` },
              { label: 'Assigned Projects', value: projects.data ? `${pad2(projects.data.length)} (${names || 'none'})` : '—', mono: true, accent: true },
            ]}
            onSave={(v) => employeeApi.updateProfile(v)} onSaved={setUser}
          />
        )}
      </main>
    </>
  );
}
