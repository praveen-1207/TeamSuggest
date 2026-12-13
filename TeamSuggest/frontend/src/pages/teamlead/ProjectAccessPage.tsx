import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { EmptyState, ErrorState, LoadingBlock } from '../../components/common/Feedback';
import { StatusBadge } from '../../components/common/StatusBadge';
import { PageMain, TopBar } from '../../components/layout/TopBar';
import { DataTable, Pager, Row, Td, TdId, TdMuted, TdTitle } from '../../components/tables/DataTable';
import { useAuth } from '../../context/AuthContext';
import { useLeadProjects, useLeadSuggestions } from '../../hooks/queries';
import { errorMessage } from '../../services/api';

export default function ProjectAccessPage() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const projects = useLeadProjects();
  const [page, setPage] = useState(1);

  const list = projects.data ?? [];
  const selected = list.find((p) => p.code === params.get('project')) ?? list[0];
  useEffect(() => { setPage(1); }, [selected?.id]);

  const sugg = useLeadSuggestions({ project_id: selected?.id, page, page_size: 10 }, !!selected);
  const teamLabel = user?.team.name ?? 'your team';

  return (
    <>
      <TopBar index="Projects" title={`${teamLabel} projects`} />
      <PageMain>
        <div>
          <h1 className="font-headline text-headline-lg text-ink">Projects</h1>
          <p className="font-body text-body-md text-on-surface-variant">
            Review your team’s projects, assigned members, and suggestions. Choose a project to see its suggestions.
          </p>
        </div>
        {projects.isLoading && <LoadingBlock />}
        {projects.isError && <ErrorState message={errorMessage(projects.error)} onRetry={() => projects.refetch()} />}
        {projects.data && list.length === 0 && <EmptyState title="No projects" text="This team has no projects yet." />}

        {selected && (
          <>
            <section className="grid grid-cols-1 lg:grid-cols-3 gap-6" aria-label="Team projects">
              {list.map((p) => {
                const active = p.id === selected.id;
                const stat = (label: string, v: number, cls = 'text-ink') => (
                  <div><span className="font-body text-body-sm text-on-surface-variant block">{label}</span><span className={`font-body text-body-sm font-semibold tabular-nums ${cls}`}>{v}</span></div>
                );
                return (
                  <article key={p.id} aria-current={active} className={`surface-card p-gutter-lg flex flex-col justify-between gap-gutter-md ${active ? 'border-primary ring-2 ring-primary/10' : ''}`}>
                    <header className="flex flex-col gap-1 border-b border-rule-gray pb-gutter-sm">
                      <span className="font-body text-body-sm text-on-surface-variant">{p.category || 'Project'}</span>
                      <h3 className="font-headline text-headline-md text-ink">{p.name}</h3>
                    </header>
                    <p className="font-body text-body-sm text-on-surface-variant">{p.description}</p>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 border-y border-rule-gray py-gutter-sm">
                      {stat('Suggestions', p.stats.total)}{stat('To review', p.stats.pending + p.stats.under_review, 'text-secondary')}
                      {stat('Approved', p.stats.approved, 'text-mineral-blue')}{stat('Declined', p.stats.rejected)}
                    </div>
                    <div>
                      <span className="font-body text-body-sm text-on-surface-variant block mb-1">Assigned members</span>
                      <p className="font-body text-body-sm text-ink">{p.member_names.join(', ') || '—'}</p>
                    </div>
                    <button type="button" onClick={() => setParams({ project: p.code })}
                      className={`px-4 py-2 rounded-lg border font-body text-body-sm font-semibold transition-colors duration-state-change ${active ? 'bg-primary-container text-on-primary-container border-primary-container' : 'bg-mineral-blue text-on-mineral-blue border-mineral-blue hover:bg-on-primary-container hover:border-on-primary-container'}`}>
                      {active ? 'Selected' : 'View suggestions'}
                    </button>
                  </article>
                );
              })}
            </section>

            <section className="surface-card p-6 flex flex-col gap-4" aria-label="Selected project suggestions">
              <header className="border-b border-rule-gray pb-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-headline text-headline-md text-ink">{selected.name} suggestions</h2>
                </div>
                <span className="font-body text-body-sm text-on-surface-variant">Members: {selected.member_names.join(', ') || 'None assigned'}</span>
              </header>
              {sugg.isLoading && <LoadingBlock />}
              {sugg.isError && <ErrorState message={errorMessage(sugg.error)} onRetry={() => sugg.refetch()} />}
              {sugg.data && sugg.data.items.length === 0 && <EmptyState title="No suggestions" text="Nothing has been submitted for this project yet." />}
              {sugg.data && sugg.data.items.length > 0 && (
                <div className="flex flex-col gap-3">
                  <DataTable columns={['ID', 'Title', 'Author', 'Status', 'Action']} caption={`${selected.name} suggestions`}>
                    {sugg.data.items.map((s) => (
                      <Row key={s.id}>
                        <TdId>{s.ref}</TdId><TdTitle>{s.title}</TdTitle><TdMuted>{s.submitted_by.full_name}</TdMuted>
                        <Td><StatusBadge status={s.status} /></Td>
                        <Td><Link to={`/lead/review/${s.id}`} className="px-3 py-1.5 border border-rule-gray rounded-lg font-body text-body-sm font-semibold hover:bg-surface-container-low transition-colors duration-state-change inline-block">Review</Link></Td>
                      </Row>
                    ))}
                  </DataTable>
                  <Pager page={sugg.data.page} pageSize={sugg.data.page_size} total={sugg.data.total} onPage={setPage} />
                </div>
              )}
            </section>
          </>
        )}
      </PageMain>
    </>
  );
}
