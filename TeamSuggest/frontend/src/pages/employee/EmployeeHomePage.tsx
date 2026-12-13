import { Plus } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ButtonLink } from '../../components/common/Button';
import { EmptyState, ErrorState, LoadingBlock } from '../../components/common/Feedback';
import { StatusBadge } from '../../components/common/StatusBadge';
import { PageMain, SectionHeading, TopBar } from '../../components/layout/TopBar';
import { DataTable, Row, TdId, TdMono, TdMuted, TdTitle, Td } from '../../components/tables/DataTable';
import { useEmployeeDashboard } from '../../hooks/queries';
import { errorMessage } from '../../services/api';
import { fmtDate, pad2, plural } from '../../utils/format';

export default function EmployeeHomePage() {
  const q = useEmployeeDashboard();
  const d = q.data;
  return (
    <>
      <TopBar index="01 // HOME" title="ASSIGNED PROJECT INDEX"
        action={<ButtonLink to="/employee/submit"><Plus size={20} aria-hidden="true" />Submit Suggestion</ButtonLink>} />
      <PageMain>
        {q.isLoading && <LoadingBlock />}
        {q.isError && <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />}
        {d && (
          <>
            <section className="border border-rule-gray bg-surface-container-lowest rounded-lg p-6 flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div className="flex flex-col gap-2">
                <span className="font-label text-label-sm text-olive-ink uppercase">INNOVATETECH // {d.me.team.name.toUpperCase()}</span>
                <h1 className="font-headline text-display-lg-mobile md:text-headline-lg text-ink">Welcome back, {d.me.full_name}.</h1>
                <p className="font-body text-body-md text-on-surface-variant max-w-prose">
                  Propose technical or UX improvements for your assigned projects below, and track Team Lead review decisions in real time.
                </p>
              </div>
              <div className="flex items-center gap-6 border-t md:border-t-0 md:border-l border-rule-gray pt-4 md:pt-0 md:pl-6 shrink-0">
                <div><span className="font-label text-label-sm text-on-surface-variant uppercase block">ASSIGNED</span>
                  <span className="font-headline text-headline-lg text-ink tabular-nums">{pad2(d.assigned_projects.length)}</span></div>
                <div><span className="font-label text-label-sm text-on-surface-variant uppercase block">SUBMITTED</span>
                  <span className="font-headline text-headline-lg text-mineral-blue tabular-nums">{pad2(d.suggestion_total)}</span></div>
              </div>
            </section>

            <section className="flex flex-col gap-4">
              <SectionHeading title="Assigned Projects" meta="VISIBILITY: INDIVIDUAL ASSIGNMENT" />
              {d.assigned_projects.length === 0 ? (
                <EmptyState title="No projects assigned yet" text="Your Team Lead hasn’t assigned you to a project. Suggestions can only be submitted for assigned projects." />
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {d.assigned_projects.map((p) => (
                    <article key={p.id} className="bg-surface-container-lowest border border-rule-gray p-gutter-lg rounded-lg flex flex-col justify-between gap-gutter-md">
                      <header className="flex flex-col gap-1 border-b border-rule-gray pb-gutter-sm">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-label text-label-sm text-olive-ink uppercase">{p.code}{p.category ? ` // ${p.category.toUpperCase()}` : ''}</span>
                          <span className="font-label text-label-sm text-mineral-blue uppercase">ASSIGNED</span>
                        </div>
                        <h3 className="font-headline text-headline-md text-ink">{p.name}</h3>
                      </header>
                      <p className="font-body text-body-md text-on-surface-variant">{p.description}</p>
                      <footer className="pt-gutter-sm border-t border-rule-gray flex items-center justify-between gap-3">
                        <span className="font-label text-label-sm text-on-surface-variant tabular-nums">{plural(p.suggestion_count, 'SUGGESTION')}</span>
                        <Link to={`/employee/submit?project=${encodeURIComponent(p.code)}`}
                          className="inline-flex items-center gap-1.5 bg-mineral-blue text-on-mineral-blue px-4 py-2 rounded-lg uppercase hover:bg-ink transition-colors duration-state-change font-label text-label-md">
                          Submit Suggestion
                        </Link>
                      </footer>
                    </article>
                  ))}
                </div>
              )}
            </section>

            <section className="flex flex-col gap-4">
              <SectionHeading title="Recent Suggestions" meta={`LATEST ${d.recent_suggestions.length}`} />
              {d.recent_suggestions.length === 0 ? (
                <EmptyState title="No suggestions yet" text="Submit your first suggestion on an assigned project to start the review cue." />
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
              <Link to="/employee/suggestions" className="self-end font-label text-label-sm text-mineral-blue uppercase hover:text-ink">View all suggestions →</Link>
            </section>
          </>
        )}
      </PageMain>
    </>
  );
}
