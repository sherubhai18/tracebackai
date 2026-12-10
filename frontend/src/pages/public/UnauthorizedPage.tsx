import { Link } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { Card } from '../../components/ui/Primitives';

export function UnauthorizedPage() {
  const { user } = useAuth();
  const backPath = user ? (user.role === 'ADMIN' ? '/admin' : '/app') : '/';

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#FAFAFC] px-4">
      <Card className="max-w-md p-8 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50 text-red-600">
          <ShieldAlert className="h-6 w-6" />
        </div>
        <h1 className="mt-4 text-xl font-bold text-[#241A3A]">Access Denied</h1>
        <p className="mt-2 text-sm text-[#64748B]">
          You do not have permission to view this area. Administrator screens are enforced by
          server-side role authorization.
        </p>
        <div className="mt-6">
          <Link
            to={backPath}
            className="inline-flex h-11 items-center justify-center rounded-xl bg-[#6D3BE8] px-4.5 text-sm font-medium text-white hover:bg-[#5B2FD1]"
          >
            Return to Permitted Portal
          </Link>
        </div>
      </Card>
    </main>
  );
}
