import { ClipboardCheck, ClipboardList, FolderCog, House, LayoutDashboard, LogOut, Menu, Settings, User, Users, type LucideIcon } from 'lucide-react';
import { memo, useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useEmployeeDashboard, useLeadDashboard } from '../../hooks/queries';
import { pad2, plural } from '../../utils/format';

interface Item { to: string; label: string; icon: LucideIcon; end?: boolean; count?: string }

const linkBase = 'px-5 py-3.5 flex items-center justify-between transition-colors duration-state-change';

function NavItem({ item, onNavigate }: { item: Item; onNavigate: () => void }) {
  const Icon = item.icon;
  return (
    <NavLink
      to={item.to} end={item.end} onClick={onNavigate}
      className={({ isActive }) => `${linkBase} ${isActive ? 'bg-ink text-chalk' : 'text-ink hover:bg-surface-container'}`}
    >
      {({ isActive }) => (
        <>
          <span className="flex items-center gap-3">
            <Icon size={20} aria-hidden="true" />
            <span className="font-label text-label-md uppercase">{item.label}</span>
          </span>
          {isActive && <span className="w-1.5 h-1.5 bg-vermilion inline-block" aria-hidden="true" />}
          {!isActive && item.count && <span className="font-label text-label-sm text-olive-ink tabular-nums">{item.count}</span>}
        </>
      )}
    </NavLink>
  );
}

function SidebarImpl() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const isLead = user?.role === 'TEAM_LEAD';
  // Both hooks always run (rules of hooks); `enabled` ensures only the caller's role actually fetches.
  const emp = useEmployeeDashboard(!isLead).data;
  const lead = useLeadDashboard(isLead).data;

  const items: Item[] = isLead
    ? [
        { to: '/lead', label: 'Dashboard', icon: LayoutDashboard, end: true },
        { to: '/lead/team', label: 'Team Overview', icon: Users },
        { to: '/lead/projects', label: 'Project Access', icon: FolderCog },
        { to: '/lead/review', label: 'Suggestion Review', icon: ClipboardCheck },
        { to: '/lead/profile', label: 'Settings', icon: Settings },
      ]
    : [
        { to: '/employee', label: 'Home', icon: House, end: true },
        { to: '/employee/suggestions', label: 'My Suggestions', icon: ClipboardList, count: emp ? pad2(emp.suggestion_total) : undefined },
        { to: '/employee/profile', label: 'Profile', icon: User },
      ];

  const footer = isLead
    ? [`SCOPE // ${(user?.team.name ?? '').toUpperCase()}`, lead ? plural(lead.kpis.projects, 'TEAM PROJECT') : '']
    : [`TEAM // ${(user?.team.name ?? '').replace(/ Team$/i, '').toUpperCase()}`, emp ? plural(emp.assigned_projects.length, 'ASSIGNED PROJECT') : ''];

  return (
    <aside className="w-full lg:w-64 shrink-0 border-b lg:border-b-0 lg:border-r border-ink bg-surface-container-low flex flex-col justify-between lg:min-h-screen">
      <div>
        <div className="px-5 py-4 border-b border-ink flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="w-2.5 h-2.5 bg-mineral-blue inline-block" aria-hidden="true" />
            <span className="font-label text-label-lg text-ink uppercase tracking-widest">TEAMSUGGEST</span>
          </div>
          <button type="button" aria-label="Toggle navigation" aria-expanded={open} onClick={() => setOpen((o) => !o)}
            className="lg:hidden p-1 border border-rule-gray bg-surface-container-lowest"><Menu size={20} /></button>
        </div>
        <div className="px-5 py-3 border-b border-rule-gray bg-chalk">
          <span className="font-label text-label-sm text-olive-ink uppercase block">{isLead ? 'TEAM LEAD WORKSPACE' : 'EMPLOYEE WORKSPACE'}</span>
          <span className="font-body text-body-sm text-ink font-bold">{user?.full_name} · {user?.employee_code}</span>
        </div>
        <nav aria-label={isLead ? 'Team Lead navigation' : 'Employee navigation'}
          className={`${open ? 'flex' : 'hidden'} lg:flex flex-col divide-y divide-rule-gray border-b border-rule-gray`}>
          {items.map((it) => <NavItem key={it.to} item={it} onNavigate={() => setOpen(false)} />)}
          <button type="button" onClick={async () => { await logout(); navigate('/login', { replace: true }); }}
            className={`${linkBase} gap-3 justify-start text-secondary hover:bg-error-container hover:text-on-error-container text-left`}>
            <LogOut size={20} aria-hidden="true" />
            <span className="font-label text-label-md uppercase">Logout</span>
          </button>
        </nav>
      </div>
      <div className="hidden lg:block px-5 py-4 border-t border-rule-gray">
        <span className="font-label text-label-sm text-on-surface-variant uppercase block">{footer[0]}</span>
        <span className="font-label text-label-sm text-olive-ink uppercase tabular-nums">{footer[1]}</span>
      </div>
    </aside>
  );
}

export const Sidebar = memo(SidebarImpl);
