import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { LoadingBlock } from '../components/common/Feedback';
import { homePathFor, useAuth } from '../context/AuthContext';
import type { Role } from '../types/api';

/** UX-level guard only. The API independently enforces every permission; this just avoids dead screens. */
export function RequireRole({ role }: { role: Role }) {
  const { status, user } = useAuth();
  const location = useLocation();
  if (status === 'loading') return <div className="p-8"><LoadingBlock label="Checking your account" /></div>;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  if (user.role !== role) return <Navigate to={homePathFor(user.role)} replace />;
  return <Outlet />;
}

export function RedirectHome() {
  const { status, user } = useAuth();
  if (status === 'loading') return <div className="p-8"><LoadingBlock label="Checking your account" /></div>;
  return <Navigate to={user ? homePathFor(user.role) : '/login'} replace />;
}
