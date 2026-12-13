import { EmptyState, ErrorState, LoadingBlock } from '../../components/common/Feedback';
import { PageMain, TopBar } from '../../components/layout/TopBar';
import { DataTable, Row } from '../../components/tables/DataTable';
import { useAuth } from '../../context/AuthContext';
import { useLeadMembers } from '../../hooks/queries';
import { errorMessage } from '../../services/api';

export default function TeamOverviewPage() {
  const { user } = useAuth();
  const q = useLeadMembers();
  const team = user!.team;
  const cell = 'px-4 py-3.5 border-r border-rule-gray';
  return (
    <>
      <TopBar index="Team" title={team.name} />
      <PageMain>
        <section className="surface-card p-6 flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="flex flex-col gap-2">
            <h1 className="font-headline text-headline-lg text-ink">Your team</h1>
            {team.description && <p className="font-body text-body-md text-on-surface-variant max-w-prose">{team.description}</p>}
          </div>
          <div className="border-t md:border-t-0 md:border-l border-rule-gray pt-4 md:pt-0 md:pl-6 shrink-0">
            <span className="font-body text-body-sm text-on-surface-variant block">Employees</span>
            <span className="font-headline text-display-lg text-ink tabular-nums">{q.data?.length ?? 0}</span>
          </div>
        </section>
        {q.isLoading && <LoadingBlock />}
        {q.isError && <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />}
        {q.data && q.data.length === 0 && <EmptyState title="No employees yet" text="Employees who join your team will appear here." />}
        {q.data && q.data.length > 0 && (
          <DataTable columns={['Employee', 'Email', 'Assigned Projects', 'Suggestions Submitted']} caption="Team roster">
            {q.data.map((m) => (
              <Row key={m.id}>
                <td className={`${cell} font-body text-body-md text-ink font-bold`}>{m.full_name}</td>
                <td className={`${cell} font-label text-label-sm text-on-surface-variant break-all`}>{m.email}</td>
                <td className={`${cell} font-body text-body-sm text-ink`}>{m.assigned_projects.join(', ') || '—'}</td>
                <td className="px-4 py-3.5 font-body text-body-sm text-mineral-blue tabular-nums">{m.suggestions_submitted}</td>
              </Row>
            ))}
          </DataTable>
        )}
        <p className="font-body text-body-sm text-on-surface-variant">This list shows employees on your team.</p>
      </PageMain>
    </>
  );
}
