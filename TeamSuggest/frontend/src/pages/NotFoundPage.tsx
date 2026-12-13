import { ButtonLink } from '../components/common/Button';
import { useAuth, homePathFor } from '../context/AuthContext';

export default function NotFoundPage() {
  const { user } = useAuth();
  return (
    <main className="min-h-screen flex items-center justify-center p-8">
      <div className="surface-card max-w-md p-8 flex flex-col gap-4">
        <span className="font-body text-body-sm text-on-surface-variant">Page not found</span>
        <h1 className="font-headline text-headline-md text-ink">We couldn’t find that page.</h1>
        <p className="font-body text-body-md text-on-surface-variant">The address may be mistyped, or you may not have access to it.</p>
        <ButtonLink to={user ? homePathFor(user.role) : '/login'}>Go back</ButtonLink>
      </div>
    </main>
  );
}
