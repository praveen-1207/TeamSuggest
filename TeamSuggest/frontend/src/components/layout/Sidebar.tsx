import { ClipboardCheck, ClipboardList, FolderCog, House, LayoutDashboard, Lightbulb, LogOut, Menu, Settings, User, Users, type LucideIcon } from 'lucide-react';
import { memo, useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useEmployeeDashboard, useLeadDashboard } from '../../hooks/queries';
import { plural } from '../../utils/format';

interface Item { to: string; label: string; icon: LucideIcon; end?: boolean; count?: string }

const linkBase = 'mx-3 px-3 py-3 flex items-center justify-between rounded-lg transition-colors duration-state-change';

function NavItem({ item, onNavigate }: { item: Item; onNavigate: () => void }) {
  const Icon = item.icon;
  return (
    <NavLink
      to={item.to} end={item.end} onClick={onNavigate}
      className={({ isActive }) => `${linkBase} ${isActive ? 'bg-primary-container text-on-primary-container' : 'text-on-surface-variant hover:bg-surface-container-low hover:text-ink'}`}
    >
      {({ isActive }) => (
        <>
          <span className="flex items-center gap-3">
            <Icon size={20} aria-hidden="true" />
            <span className="font-body text-body-sm font-semibold">{item.label}</span>
          </span>
          {isActive && <span className="w-1.5 h-1.5 bg-primary rounded-full inline-block" aria-hidden="true" />}
          {!isActive && item.count && <span className="font-body text-body-sm text-on-surface-variant tabular-nums">{item.count}</span>}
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
        { to: '/lead', label: 'Overview', icon: LayoutDashboard, end: true },
        { to: '/lead/team', label: 'Team', icon: Users },
        { to: '/lead/projects', label: 'Projects', icon: FolderCog },
        { to: '/lead/review', label: 'Reviews', icon: ClipboardCheck },
        { to: '/lead/profile', label: 'Settings', icon: Settings },
      ]
    : [
        { to: '/employee', label: 'Home', icon: House, end: true },
        { to: '/employee/suggestions', label: 'My suggestions', icon: ClipboardList, count: emp ? String(emp.suggestion_total) : undefined },
        { to: '/employee/profile', label: 'Profile', icon: User },
      ];

  const teamName = user?.team.name ?? 'Your team';
  const teamSummary = isLead
    ? lead ? plural(lead.kpis.projects, 'project') : 'Team projects'
    : emp ? plural(emp.assigned_projects.length, 'assigned project') : 'Assigned projects';

  return (
    <aside className="w-full lg:w-64 shrink-0 border-b lg:border-b-0 lg:border-r border-rule-gray bg-white flex flex-col justify-between lg:min-h-screen">
      <div>
        <div className="px-5 py-4 border-b border-rule-gray flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="w-9 h-9 rounded-xl bg-primary-container text-primary inline-flex items-center justify-center" aria-hidden="true"><Lightbulb size={20} /></span>
            <span className="font-headline text-title-md text-ink">TeamSuggest</span>
          </div>
          <button type="button" aria-label="Toggle navigation" aria-expanded={open} onClick={() => setOpen((o) => !o)}
            className="lg:hidden p-2 border border-rule-gray bg-white rounded-lg hover:bg-surface-container-low"><Menu size={20} /></button>
        </div>
        <div className="px-5 py-4 border-b border-rule-gray bg-surface-container-low">
          <span className="font-body text-body-sm text-on-surface-variant block">{isLead ? 'Team lead' : 'Employee'}</span>
          <span className="font-body text-body-sm text-ink font-bold block truncate">{user?.full_name}</span>
          <span className="font-body text-body-sm text-on-surface-variant block truncate">{teamName}</span>
        </div>
        <nav aria-label={isLead ? 'Team Lead navigation' : 'Employee navigation'}
          className={`${open ? 'flex' : 'hidden'} lg:flex flex-col py-3`}>
          {items.map((it) => <NavItem key={it.to} item={it} onNavigate={() => setOpen(false)} />)}
          <button type="button" onClick={async () => { await logout(); navigate('/login', { replace: true }); }}
            className={`${linkBase} gap-3 justify-start text-on-surface-variant hover:bg-error-container hover:text-on-error-container text-left`}>
            <LogOut size={20} aria-hidden="true" />
            <span className="font-body text-body-sm font-semibold">Sign out</span>
          </button>
        </nav>
      </div>
      <div className="hidden lg:block px-5 py-4 border-t border-rule-gray">
        <span className="font-body text-body-sm text-on-surface-variant block truncate">{teamName}</span>
        <span className="font-body text-body-sm text-olive-ink">{teamSummary}</span>
      </div>
    </aside>
  );
}

export const Sidebar = memo(SidebarImpl);
