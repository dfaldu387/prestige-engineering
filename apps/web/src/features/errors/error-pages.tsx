import { Link } from 'react-router-dom';
import { ShieldAlert, SearchX } from 'lucide-react';
import { Button } from '../../components/ui/button';

export function ForbiddenPage() {
  return (
    <div className="flex flex-col items-center justify-center gap-4 py-24 text-center">
      <div className="flex size-14 items-center justify-center rounded-full bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300">
        <ShieldAlert className="size-7" aria-hidden="true" />
      </div>
      <h1 className="text-xl font-semibold text-foreground">You don’t have access to this page</h1>
      <p className="max-w-md text-sm text-muted-foreground">
        Your role does not include the permission needed to view it. Ask a Super Admin if you need access.
      </p>
      <Button asChild variant="outline">
        <Link to="/dashboard">Back to dashboard</Link>
      </Button>
    </div>
  );
}

export function NotFoundPage() {
  return (
    <div className="flex flex-col items-center justify-center gap-4 py-24 text-center">
      <div className="flex size-14 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <SearchX className="size-7" aria-hidden="true" />
      </div>
      <h1 className="text-xl font-semibold text-foreground">Page not found</h1>
      <p className="max-w-md text-sm text-muted-foreground">
        The page you are looking for does not exist or has moved.
      </p>
      <Button asChild>
        <Link to="/dashboard">Go to dashboard</Link>
      </Button>
    </div>
  );
}
