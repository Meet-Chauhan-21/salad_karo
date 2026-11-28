import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useAuth, UserRole } from '@/contexts/AuthContext';

interface AdminRouteProps {
  children: React.ReactNode;
  /** Roles allowed on this route. Defaults to every staff role. */
  roles?: Exclude<UserRole, 'user'>[];
}

/**
 * Client-side guard for the admin panel. The real protection is on the server
 * (every admin API checks the role stored in the database); this only decides what to render.
 */
const AdminRoute: React.FC<AdminRouteProps> = ({ children, roles = ['kitchen', 'admin', 'super_admin'] }) => {
  const { user, isVerified, isStaff, isKitchen, isRider } = useAuth();
  const location = useLocation();

  // Wait for the server to confirm the session before showing admin UI.
  if (!isVerified) {
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3">
        <Loader2 className="h-8 w-8 animate-spin text-brand-600" />
        <p className="text-sm text-ink-500">Verifying access…</p>
      </div>
    );
  }

  if (!user) return <Navigate to="/staff/login" replace state={{ from: location.pathname }} />;
  if (!isStaff) return <Navigate to="/" replace />;
  if (!roles.includes(user.role as Exclude<UserRole, 'user'>)) {
    return <Navigate to={isRider ? '/admin/deliveries' : isKitchen ? '/admin/orders' : '/admin/dashboard'} replace />;
  }

  return <>{children}</>;
};

export default AdminRoute;
