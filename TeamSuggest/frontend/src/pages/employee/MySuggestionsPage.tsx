import { Plus, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ButtonLink } from '../../components/common/Button';
import { EmptyState, ErrorState, LoadingBlock } from '../../components/common/Feedback';
import { SuggestionDetailDialog } from '../../components/common/SuggestionDetailDialog';
import { StatusBadge } from '../../components/common/StatusBadge';
import { PageMain, TopBar } from '../../components/layout/TopBar';
import { DataTable, Pager, Row, Td, TdId, TdMono, TdMuted, TdTitle } from '../../components/tables/DataTable';
import { controlClass } from '../../components/forms/Field';
import { useDebounced } from '../../hooks/useDebounced';
import { useEmployeeProjects, useEmployeeSuggestion, useEmployeeSuggestions } from '../../hooks/queries';
import { errorMessage } from '../../services/api';
import type { SuggestionStatus } from '../../types/api';
import { fmtDate } from '../../utils/format';

const PAGE_SIZE = 10;

export default function MySuggestionsPage() {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<SuggestionStatus | ''>('');
  const [projectId, setProjectId] = useState('');
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<string | null>(null);
  const q = useDebounced(search.trim(), 300);

  useEffect(() => { setPage(1); }, [q, status, projectId]);       // any filter change returns to page 1

  const projects = useEmployeeProjects();
  const list = useEmployeeSuggestions({ page, page_size: PAGE_SIZE, q: q || undefined, status, project_id: projectId || undefined });
  const detail = useEmployeeSuggestion(openId);
  const data = list.data;
  const filtered = !!(q || status || projectId);

  return (
    <>
      <TopBar index="02 // MY SUGGESTIONS" title="SUBMISSION LOG & REMARKS"
        action={<ButtonLink to="/employee/submit"><Plus size={20} aria-hidden="true" />Submit Suggestion</ButtonLink>} />
      <PageMain>
        <div className="flex flex-col gap-1">
          <h1 className="font-headline text-headline-lg text-ink">My Suggestions</h1>
          <p className="font-body text-body-md text-on-surface-variant">Inspect your submitted improvement requests and read Team Lead review remarks.</p>
        </div>

        <section aria-label="Filters" className="border border-rule-gray bg-surface-container-lowest rounded-lg p-4 grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <label className="md:col-span-5 flex flex-col gap-1.5">
            <span className="font-label text-label-sm text-ink uppercase">Search</span>
            <div className="relative flex items-center">
              <Search size={20} className="text-on-surface-variant absolute left-3 pointer-events-none" aria-hidden="true" />
              <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search title or ID..." maxLength={100}
                className={`${controlClass} pl-10 pr-3 py-2`} />
            </div>
          </label>
          <label className="md:col-span-3 flex flex-col gap-1.5">
            <span className="font-label text-label-sm text-ink uppercase">Status</span>
            <select value={status} onChange={(e) => setStatus(e.target.value as SuggestionStatus | '')} className={`${controlClass} py-2`}>
              <option value="">All Statuses</option>
              <option value="PENDING">Pending</option>
              <option value="UNDER_REVIEW">Under Review</option>
              <option value="APPROVED">Approved</option>
              <option value="REJECTED">Rejected</option>
            </select>
          </label>
          <label className="md:col-span-4 flex flex-col gap-1.5">
            <span className="font-label text-label-sm text-ink uppercase">Assigned Project</span>
            <select value={projectId} onChange={(e) => setProjectId(e.target.value)} className={`${controlClass} py-2`}>
              <option value="">All Assigned Projects</option>
              {projects.data?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
        </section>

        {list.isLoading && <LoadingBlock />}
        {list.isError && <ErrorState message={errorMessage(list.error)} onRetry={() => list.refetch()} />}
        {data && data.items.length === 0 && (
          filtered
            ? <EmptyState title="No matching suggestions" text="Adjust your search query or clear the status/project filters." />
            : <EmptyState title="No suggestions yet" text="Submit your first suggestion on an assigned project." />
        )}
        {data && data.items.length > 0 && (
          <div className={`flex flex-col gap-3 transition-opacity duration-state-change ${list.isPlaceholderData ? 'opacity-60' : ''}`} aria-busy={list.isPlaceholderData}>
            <DataTable columns={['ID', 'Suggestion Title', 'Project', 'Submitted', 'Status', 'Action']} caption="My suggestions">
              {data.items.map((s) => (
                <Row key={s.id}>
                  <TdId>{s.ref}</TdId><TdTitle>{s.title}</TdTitle><TdMuted>{s.project.name}</TdMuted>
                  <TdMono>{fmtDate(s.created_at)}</TdMono><Td><StatusBadge status={s.status} /></Td>
                  <Td>
                    <button type="button" onClick={() => setOpenId(s.id)} aria-label={`View details for ${s.ref}`}
                      className="px-3 py-1.5 border border-ink rounded-md font-label text-label-sm uppercase hover:bg-ink hover:text-chalk transition-colors duration-state-change whitespace-nowrap">
                      View Details
                    </button>
                  </Td>
                </Row>
              ))}
            </DataTable>
            <Pager page={data.page} pageSize={data.page_size} total={data.total} onPage={setPage} />
          </div>
        )}
        <SuggestionDetailDialog id={openId} query={detail} onClose={() => setOpenId(null)} />
      </PageMain>
    </>
  );
}
