import { EmptyState, ErrorState, LoadingBlock } from '../../components/common/Feedback';
import { PageMain, TopBar } from '../../components/layout/TopBar';
import { DataTable, Row } from '../../components/tables/DataTable';
import { useAuth } from '../../context/AuthContext';
import { useLeadMembers } from '../../hooks/queries';
import { errorMessage } from '../../services/api';
import { pad2 } from '../../utils/format';

export default function TeamOverviewPage() {
  const { user } = useAuth();
  const q = useLeadMembers();
  const team = user!.team;
  const cell = 'px-4 py-3.5 border-r border-rule-gray';
  return (
    <>
      <TopBar index="02 // TEAM OVERVIEW" title={`${team.name.toUpperCase().replace(' TEAM', '')} TEAM ROSTER`} />
      <PageMain>
        <section className="border border-rule-gray bg-surface-container-lowest rounded-lg p-6 flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="flex flex-col gap-2">
            <span className="font-label text-label-sm text-olive-ink uppercase">INNOVATETECH // {team.code}</span>
            <h1 className="font-headline text-headline-lg text-ink">{team.name}</h1>
            {team.description && <p className="font-body text-body-md text-on-surface-variant max-w-prose">{team.description} Strictly scoped to {team.name} members only.</p>}
          </div>
          <div className="border-t md:border-t-0 md:border-l border-rule-gray pt-4 md:pt-0 md:pl-6 shrink-0">
            <span className="font-label text-label-sm text-on-surface-variant uppercase block">TOTAL MEMBERS</span>
            <span className="font-headline text-display-lg text-ink tabular-nums">{pad2(q.data?.length ?? 0)}</span>
          </div>
        </section>
        {q.isLoading && <LoadingBlock />}
        {q.isError && <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />}
        {q.data && q.data.length === 0 && <EmptyState title="No team members" text="No employees are assigned to this team yet." />}
        {q.data && q.data.length > 0 && (
          <DataTable columns={['Employee', 'Email', 'Assigned Projects', 'Suggestions Submitted']} caption="Team roster">
            {q.data.map((m) => (
              <Row key={m.id}>
                <td className={`${cell} font-body text-body-md text-ink font-bold`}>{m.full_name} <span className="font-label text-label-sm text-olive-ink font-normal ml-1">{m.employee_code}</span></td>
                <td className={`${cell} font-label text-label-sm text-on-surface-variant break-all`}>{m.email}</td>
                <td className={`${cell} font-body text-body-sm text-ink`}>{m.assigned_projects.join(', ') || '—'}</td>
                <td className="px-4 py-3.5 font-label text-label-md text-mineral-blue tabular-nums">{pad2(m.suggestions_submitted)}</td>
              </Row>
            ))}
          </DataTable>
        )}
        <p className="font-label text-label-sm text-on-surface-variant uppercase">ROSTER SHOWS EMPLOYEES ONLY · TEAM LEADS ARE EXCLUDED FROM THE COUNT</p>
      </PageMain>
    </>
  );
}
