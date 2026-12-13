import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { EmptyState, ErrorState, LoadingBlock } from '../../components/common/Feedback';
import { StatusBadge } from '../../components/common/StatusBadge';
import { PageMain, TopBar } from '../../components/layout/TopBar';
import { DataTable, Pager, Row, Td, TdId, TdMuted, TdTitle } from '../../components/tables/DataTable';
import { useAuth } from '../../context/AuthContext';
import { useLeadProjects, useLeadSuggestions } from '../../hooks/queries';
import { errorMessage } from '../../services/api';
import { pad2 } from '../../utils/format';

export default function ProjectAccessPage() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const projects = useLeadProjects();
  const [page, setPage] = useState(1);

  const list = projects.data ?? [];
  const selected = list.find((p) => p.code === params.get('project')) ?? list[0];
  useEffect(() => { setPage(1); }, [selected?.id]);

  const sugg = useLeadSuggestions({ project_id: selected?.id, page, page_size: 10 }, !!selected);
  const teamLabel = (user?.team.name ?? 'TEAM').toUpperCase();

  return (
    <>
      <TopBar index="03 // PROJECT ACCESS" title={`ALL ${teamLabel.replace(' TEAM', '')} TEAM PROJECTS`} />
      <PageMain>
        <div>
          <h1 className="font-headline text-headline-lg text-ink">Project Access</h1>
          <p className="font-body text-body-md text-on-surface-variant">
            Inspect all {list.length ? pad2(list.length) : ''} {user?.team.name} projects, member assignments, and suggestion breakdowns. Select a project to view its queue.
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
                  <div><span className="font-label text-label-sm text-on-surface-variant uppercase block">{label}</span><span className={`font-label text-label-md tabular-nums ${cls}`}>{pad2(v)}</span></div>
                );
                return (
                  <article key={p.id} aria-current={active} className={`bg-surface-container-lowest border ${active ? 'border-ink' : 'border-rule-gray'} p-gutter-lg rounded-lg flex flex-col justify-between gap-gutter-md`}>
                    <header className="flex flex-col gap-1 border-b border-rule-gray pb-gutter-sm">
                      <span className="font-label text-label-sm text-olive-ink uppercase">{p.code}{p.category ? ` // ${p.category.toUpperCase()}` : ''}</span>
                      <h3 className="font-headline text-headline-md text-ink">{p.name}</h3>
                    </header>
                    <p className="font-body text-body-sm text-on-surface-variant">{p.description}</p>
                    <div className="grid grid-cols-4 gap-2 border-y border-rule-gray py-gutter-sm">
                      {stat('TOT', p.stats.total)}{stat('PND', p.stats.pending + p.stats.under_review, 'text-secondary')}
                      {stat('APP', p.stats.approved, 'text-mineral-blue')}{stat('REJ', p.stats.rejected)}
                    </div>
                    <div>
                      <span className="font-label text-label-sm text-on-surface-variant uppercase block mb-1">MEMBERS</span>
                      <p className="font-body text-body-sm text-ink">{p.member_names.join(', ') || '—'}</p>
                    </div>
                    <button type="button" onClick={() => setParams({ project: p.code })}
                      className={`px-4 py-2 rounded-md border font-label text-label-md uppercase transition-colors duration-state-change ${active ? 'bg-ink text-chalk border-ink' : 'bg-mineral-blue text-on-mineral-blue border-mineral-blue hover:bg-ink hover:border-ink'}`}>
                      {active ? 'Viewing Queue' : 'Inspect Project Queue'}
                    </button>
                  </article>
                );
              })}
            </section>

            <section className="border border-ink bg-surface-container-lowest rounded-lg p-6 flex flex-col gap-4" aria-label="Selected project queue">
              <header className="border-b border-rule-gray pb-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="font-label text-label-sm text-olive-ink uppercase block">{selected.code}</span>
                  <h2 className="font-headline text-headline-md text-ink">{selected.name} — Suggestions</h2>
                </div>
                <span className="font-label text-label-sm text-on-surface-variant uppercase">MEMBERS: {selected.member_names.join(', ').toUpperCase() || '—'}</span>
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
                        <Td><Link to={`/lead/review/${s.id}`} className="px-3 py-1.5 border border-ink rounded-md font-label text-label-sm uppercase hover:bg-ink hover:text-chalk transition-colors duration-state-change inline-block">Review</Link></Td>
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
