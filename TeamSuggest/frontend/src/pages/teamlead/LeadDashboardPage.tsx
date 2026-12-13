import { ClipboardCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ButtonLink } from '../../components/common/Button';
import { EmptyState, ErrorState, LoadingBlock } from '../../components/common/Feedback';
import { ReviewStateBadge, StatusBadge } from '../../components/common/StatusBadge';
import { PageMain, SectionHeading, TopBar } from '../../components/layout/TopBar';
import { DataTable, Row, Td, TdId, TdMono, TdMuted, TdTitle } from '../../components/tables/DataTable';
import { useLeadDashboard } from '../../hooks/queries';
import { errorMessage } from '../../services/api';
import { fmtDate } from '../../utils/format';

const card = 'surface-card p-gutter-lg flex flex-col justify-between gap-gutter-sm';
const cardHead = 'flex items-center justify-between border-b border-rule-gray pb-gutter-sm';

export default function LeadDashboardPage() {
  const q = useLeadDashboard();
  const d = q.data;
  return (
    <>
      <TopBar index="Overview" title={d?.team.name ?? 'Team overview'}
        action={<ButtonLink to="/lead/review"><ClipboardCheck size={20} aria-hidden="true" />Review suggestions</ButtonLink>} />
      <PageMain>
        {q.isLoading && <LoadingBlock />}
        {q.isError && <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />}
        {d && (
          <>
            <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4" aria-label="Team metrics">
              <article className={card}>
                <header className={cardHead}><h2 className="font-body text-body-sm text-on-surface-variant font-semibold">Team members</h2></header>
                <p className="font-headline text-display-lg text-ink tabular-nums">{d.kpis.members}</p>
              </article>
              <article className={card}>
                <header className={cardHead}><h2 className="font-body text-body-sm text-on-surface-variant font-semibold">Projects</h2></header>
                <p className="font-headline text-display-lg text-ink tabular-nums">{d.kpis.projects}</p>
              </article>
              <article className={card}>
                <header className={cardHead}>
                  <h2 className="font-body text-body-sm text-on-surface-variant font-semibold">Waiting for review</h2>
                  {d.kpis.pending > 0 && <span className="inline-flex items-center gap-1.5"><span className="w-2 h-2 bg-vermilion rounded-full inline-block" aria-hidden="true" /><span className="font-body text-body-sm text-secondary">Needs attention</span></span>}
                </header>
                <p className="font-headline text-display-lg text-secondary tabular-nums">{d.kpis.pending}</p>
              </article>
              <article className={card}>
                <header className={cardHead}><h2 className="font-body text-body-sm text-on-surface-variant font-semibold">Approved suggestions</h2></header>
                <p className="font-headline text-display-lg text-mineral-blue tabular-nums">{d.kpis.approved}</p>
              </article>
            </section>

            <section className="flex flex-col gap-4">
              <div className="flex items-center justify-between border-b border-rule-gray pb-2">
                <h2 className="font-headline text-headline-md text-ink">Team projects</h2>
                <Link to="/lead/projects" className="font-body text-body-sm text-mineral-blue font-semibold hover:underline">View projects →</Link>
              </div>
              {d.projects.length === 0 ? <EmptyState title="No projects yet" text="This team has no projects." /> : (
                <DataTable columns={['Project Name', 'Assigned Team', 'Suggestions', 'Pending', 'Review Status', 'Action']} caption="Team projects overview">
                  {d.projects.map((p) => (
                    <Row key={p.id}>
                      <TdTitle>{p.name}</TdTitle><TdMuted>{p.team_name}</TdMuted>
                      <TdMono className="text-ink">{p.stats.total}</TdMono>
                      <TdMono className={p.stats.pending + p.stats.under_review ? 'text-secondary' : 'text-on-surface-variant'}>{p.stats.pending + p.stats.under_review}</TdMono>
                      <Td><ReviewStateBadge needsReview={p.needs_review} /></Td>
                      <Td>
                        <Link to={`/lead/projects?project=${encodeURIComponent(p.code)}`}
                          className="px-3 py-1.5 border border-rule-gray rounded-lg font-body text-body-sm font-semibold hover:bg-surface-container-low transition-colors duration-state-change whitespace-nowrap inline-block">View details</Link>
                      </Td>
                    </Row>
                  ))}
                </DataTable>
              )}
            </section>

            <section className="flex flex-col gap-4">
              <SectionHeading title="Recent suggestions" />
              {d.recent_suggestions.length === 0 ? <EmptyState title="No suggestions yet" text="Ideas submitted by your team will appear here." /> : (
                <DataTable columns={['ID', 'Suggestion Title', 'Employee', 'Project', 'Submitted', 'Status', 'Action']} caption="Recent suggestions">
                  {d.recent_suggestions.map((s) => (
                    <Row key={s.id}>
                      <TdId>{s.ref}</TdId><TdTitle>{s.title}</TdTitle><TdMuted>{s.submitted_by.full_name}</TdMuted><TdMuted>{s.project.name}</TdMuted>
                      <TdMono>{fmtDate(s.created_at)}</TdMono><Td><StatusBadge status={s.status} /></Td>
                      <Td>
                        <Link to={`/lead/review/${s.id}`}
                          className="px-3 py-1.5 bg-mineral-blue text-on-mineral-blue border border-mineral-blue rounded-lg font-body text-body-sm font-semibold hover:bg-on-primary-container hover:border-on-primary-container transition-colors duration-state-change inline-block">Review</Link>
                      </Td>
                    </Row>
                  ))}
                </DataTable>
              )}
            </section>
          </>
        )}
      </PageMain>
    </>
  );
}
