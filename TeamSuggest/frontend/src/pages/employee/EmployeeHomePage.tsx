import { Plus } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ButtonLink } from '../../components/common/Button';
import { EmptyState, ErrorState, LoadingBlock } from '../../components/common/Feedback';
import { StatusBadge } from '../../components/common/StatusBadge';
import { PageMain, SectionHeading, TopBar } from '../../components/layout/TopBar';
import { DataTable, Row, TdId, TdMono, TdMuted, TdTitle, Td } from '../../components/tables/DataTable';
import { useEmployeeDashboard } from '../../hooks/queries';
import { errorMessage } from '../../services/api';
import { fmtDate, plural } from '../../utils/format';

export default function EmployeeHomePage() {
  const q = useEmployeeDashboard();
  const d = q.data;
  return (
    <>
      <TopBar index="Home" title="Your assigned projects"
        action={<ButtonLink to="/employee/submit"><Plus size={20} aria-hidden="true" />Submit Suggestion</ButtonLink>} />
      <PageMain>
        {q.isLoading && <LoadingBlock />}
        {q.isError && <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />}
        {d && (
          <>
            <section className="surface-card p-6 flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div className="flex flex-col gap-2">
                <span className="font-body text-body-sm text-on-surface-variant">{d.me.team.name}</span>
                <h1 className="font-headline text-display-lg-mobile md:text-headline-lg text-ink">Welcome back, {d.me.full_name}.</h1>
                <p className="font-body text-body-md text-on-surface-variant max-w-prose">
                  Share ideas for the projects you work on and follow each suggestion as it is reviewed.
                </p>
              </div>
              <div className="flex items-center gap-6 border-t md:border-t-0 md:border-l border-rule-gray pt-4 md:pt-0 md:pl-6 shrink-0">
                <div><span className="font-body text-body-sm text-on-surface-variant block">Assigned projects</span>
                  <span className="font-headline text-headline-lg text-ink tabular-nums">{d.assigned_projects.length}</span></div>
                <div><span className="font-body text-body-sm text-on-surface-variant block">Suggestions</span>
                  <span className="font-headline text-headline-lg text-mineral-blue tabular-nums">{d.suggestion_total}</span></div>
              </div>
            </section>

            <section className="flex flex-col gap-4">
              <SectionHeading title="Assigned projects" />
              {d.assigned_projects.length === 0 ? (
                <EmptyState title="No projects assigned yet" text="Your team lead will add projects here when they’re ready for you to contribute." />
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {d.assigned_projects.map((p) => (
                    <article key={p.id} className="surface-card p-gutter-lg flex flex-col justify-between gap-gutter-md">
                      <header className="flex flex-col gap-1 border-b border-rule-gray pb-gutter-sm">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-body text-body-sm text-on-surface-variant">{p.category || 'Project'}</span>
                          <span className="font-body text-body-sm text-mineral-blue">Assigned</span>
                        </div>
                        <h3 className="font-headline text-headline-md text-ink">{p.name}</h3>
                      </header>
                      <p className="font-body text-body-md text-on-surface-variant">{p.description}</p>
                      <footer className="pt-gutter-sm border-t border-rule-gray flex items-center justify-between gap-3">
                        <span className="font-body text-body-sm text-on-surface-variant tabular-nums">{plural(p.suggestion_count, 'suggestion')}</span>
                        <Link to={`/employee/submit?project=${encodeURIComponent(p.code)}`}
                          className="inline-flex items-center gap-1.5 bg-mineral-blue text-on-mineral-blue px-4 py-2 rounded-lg hover:bg-on-primary-container transition-colors duration-state-change font-body text-body-sm font-semibold">
                          Submit Suggestion
                        </Link>
                      </footer>
                    </article>
                  ))}
                </div>
              )}
            </section>

            <section className="flex flex-col gap-4">
              <SectionHeading title="Recent suggestions" />
              {d.recent_suggestions.length === 0 ? (
                <EmptyState title="No suggestions yet" text="Share your first idea for an assigned project to get the conversation started." />
              ) : (
                <DataTable columns={['ID', 'Suggestion Title', 'Project', 'Submitted', 'Status']} caption="Recent suggestions">
                  {d.recent_suggestions.map((s) => (
                    <Row key={s.id}>
                      <TdId>{s.ref}</TdId><TdTitle>{s.title}</TdTitle><TdMuted>{s.project.name}</TdMuted>
                      <TdMono>{fmtDate(s.created_at)}</TdMono><Td><StatusBadge status={s.status} /></Td>
                    </Row>
                  ))}
                </DataTable>
              )}
              <Link to="/employee/suggestions" className="self-end font-body text-body-sm text-mineral-blue font-semibold hover:text-on-primary-container">View all suggestions →</Link>
            </section>
          </>
        )}
      </PageMain>
    </>
  );
}
