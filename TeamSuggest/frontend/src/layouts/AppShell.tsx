import { Outlet } from 'react-router-dom';
import { Sidebar } from '../components/layout/Sidebar';

export function AppShell() {
  return (
    <div className="flex flex-col lg:flex-row min-h-screen bg-chalk">
      <Sidebar />
      <div className="flex-1 flex flex-col min-w-0"><Outlet /></div>
    </div>
  );
}
