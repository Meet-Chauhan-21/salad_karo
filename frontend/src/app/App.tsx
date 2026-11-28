import { Suspense } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { lazyWithRetry as lazy } from '@/lib/lazyWithRetry';
import AppProviders from '@/app/providers';
import { RouteErrorBoundary } from '@/components/common/ErrorBoundary';
import ScrollToTop from '@/components/common/ScrollToTop';
import SplashScreen from '@/components/common/SplashScreen';
import BottomDock from '@/components/layout/BottomDock';
import AdminRoute from '@/components/admin/AdminRoute';
import Home from '@/pages/store/Home';
import Menu from '@/pages/store/Menu';
import NotFound from '@/pages/NotFound';

// Storefront (code-split so the home page loads fast)
const SaladDetail = lazy(() => import('@/pages/store/SaladDetail'));
const Membership = lazy(() => import('@/pages/store/Membership'));
const Checkout = lazy(() => import('@/pages/store/Checkout'));
const Likes = lazy(() => import('@/pages/account/Likes'));
const OrderDetail = lazy(() => import('@/pages/account/OrderDetail'));
const Profile = lazy(() => import('@/pages/account/Profile'));
const Login = lazy(() => import('@/pages/auth/Login'));
const Register = lazy(() => import('@/pages/auth/Register'));
const StaffLogin = lazy(() => import('@/pages/auth/StaffLogin'));
const About = lazy(() => import('@/pages/info/About'));
const ReturnPolicy = lazy(() => import('@/pages/info/ReturnPolicy'));
const RefundPolicy = lazy(() => import('@/pages/info/RefundPolicy'));
const PrivacyPolicy = lazy(() => import('@/pages/info/PrivacyPolicy'));
const Disclaimer = lazy(() => import('@/pages/info/Disclaimer'));

// Admin panel (separate bundle — customers never download it)
const AdminLayout = lazy(() => import('@/components/admin/AdminLayout'));
const AdminDashboard = lazy(() => import('@/pages/admin/AdminDashboard'));
const AdminOrders = lazy(() => import('@/pages/admin/AdminOrders'));
const AdminKitchens = lazy(() => import('@/pages/admin/AdminKitchens'));
const AdminMyKitchen = lazy(() => import('@/pages/admin/AdminMyKitchen'));
const AdminSalads = lazy(() => import('@/pages/admin/AdminSalads'));
const AdminMemberships = lazy(() => import('@/pages/admin/AdminMemberships'));
const AdminUsers = lazy(() => import('@/pages/admin/AdminUsers'));
const AdminUserDetail = lazy(() => import('@/pages/admin/AdminUserDetail'));
const AdminTeam = lazy(() => import('@/pages/admin/AdminTeam'));
const AdminProfile = lazy(() => import('@/pages/admin/AdminProfile'));
const AdminSettings = lazy(() => import('@/pages/admin/AdminSettings'));
const AdminStorefront = lazy(() => import('@/pages/admin/AdminStorefront'));
const AdminCoupons = lazy(() => import('@/pages/admin/AdminCoupons'));
const AdminReviews = lazy(() => import('@/pages/admin/AdminReviews'));
const AdminRiders = lazy(() => import('@/pages/admin/AdminRiders'));
const RiderBoard = lazy(() => import('@/pages/admin/RiderBoard'));

const PageLoader = () => (
  <div className="flex min-h-[60vh] items-center justify-center">
    <Loader2 className="h-8 w-8 animate-spin text-brand-600" />
  </div>
);

/** Owner + store managers (not kitchen partners). */
const store = (el: JSX.Element) => <AdminRoute roles={['admin', 'super_admin']}>{el}</AdminRoute>;

const App = () => (
  <AppProviders>
    <ScrollToTop />
    <SplashScreen />
    <RouteErrorBoundary>
      <Suspense fallback={<PageLoader />}>
        <Routes>
          {/* Storefront */}
          <Route path="/" element={<Home />} />
          <Route path="/menu" element={<Menu />} />
          <Route path="/salad/:id" element={<SaladDetail />} />
          <Route path="/membership" element={<Membership />} />
          <Route path="/cart" element={<Checkout />} />
          <Route path="/checkout" element={<Checkout />} />
          <Route path="/likes" element={<Likes />} />
          <Route path="/orders/:orderId" element={<OrderDetail />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/staff/login" element={<StaffLogin />} />
          <Route path="/admin/login" element={<Navigate to="/staff/login" replace />} />
          <Route path="/about" element={<About />} />
          <Route path="/return-policy" element={<ReturnPolicy />} />
          <Route path="/refund-policy" element={<RefundPolicy />} />
          <Route path="/privacy-policy" element={<PrivacyPolicy />} />
          <Route path="/disclaimer" element={<Disclaimer />} />

          {/* Admin panel: owner, store managers, kitchen partners and delivery partners */}
          <Route path="/admin" element={<AdminRoute roles={['kitchen', 'delivery', 'admin', 'super_admin']}><AdminLayout /></AdminRoute>}>
            <Route index element={<Navigate to="dashboard" replace />} />
            <Route path="dashboard" element={<AdminRoute><AdminDashboard /></AdminRoute>} />
            <Route path="orders" element={<AdminRoute><AdminOrders /></AdminRoute>} />
            <Route path="deliveries" element={<AdminRoute roles={['delivery']}><RiderBoard /></AdminRoute>} />
            <Route path="delivery-partners" element={store(<AdminRiders />)} />
            <Route path="my-kitchen" element={<AdminRoute roles={['kitchen']}><AdminMyKitchen /></AdminRoute>} />
            <Route path="kitchens" element={store(<AdminKitchens />)} />
            <Route path="salads" element={store(<AdminSalads />)} />
            <Route path="memberships" element={store(<AdminMemberships />)} />
            <Route path="storefront" element={store(<AdminStorefront />)} />
            <Route path="coupons" element={store(<AdminCoupons />)} />
            <Route path="reviews" element={store(<AdminReviews />)} />
            <Route path="users" element={store(<AdminUsers />)} />
            <Route path="users/:userId" element={store(<AdminUserDetail />)} />
            <Route path="team" element={<AdminRoute roles={['super_admin']}><AdminTeam /></AdminRoute>} />
            <Route path="admins" element={<Navigate to="/admin/team" replace />} />
            <Route path="settings" element={store(<AdminSettings />)} />
            <Route path="profile" element={<AdminProfile />} />
            <Route path="*" element={<Navigate to="dashboard" replace />} />
          </Route>

          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    </RouteErrorBoundary>
    <BottomDock />
  </AppProviders>
);

export default App;
