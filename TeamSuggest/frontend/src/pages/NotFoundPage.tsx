import { ButtonLink } from '../components/common/Button';
import { useAuth, homePathFor } from '../context/AuthContext';

export default function NotFoundPage() {
  const { user } = useAuth();
  return (
    <main className="min-h-screen flex items-center justify-center p-8">
      <div className="max-w-md border border-ink bg-surface-container-lowest rounded-lg p-8 flex flex-col gap-4">
        <span className="font-label text-label-sm text-olive-ink uppercase">404 // NOT FOUND</span>
        <h1 className="font-headline text-headline-md text-ink">This page isn’t in the index.</h1>
        <p className="font-body text-body-md text-on-surface-variant">The address may be mistyped, or you may not have access to it.</p>
        <ButtonLink to={user ? homePathFor(user.role) : '/login'}>Back to workspace</ButtonLink>
      </div>
    </main>
  );
}
