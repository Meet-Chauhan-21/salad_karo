import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import Toaster from '@/components/common/Toaster';
import { AuthProvider } from '@/contexts/AuthContext';
import { LocationProvider } from '@/contexts/LocationContext';
import { OrderHistoryProvider } from '@/contexts/OrderHistoryContext';
import { CartProvider } from '@/contexts/CartContext';
import { LikesProvider } from '@/contexts/LikesContext';
import { OverlayProvider } from '@/contexts/OverlayContext';

const queryClient = new QueryClient({
  defaultOptions: { queries: { refetchOnWindowFocus: false, retry: 1 } },
});

/** Global providers shared by the storefront and the admin panel. */
const AppProviders: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <QueryClientProvider client={queryClient}>
    <AuthProvider>
      <LocationProvider>
        <OrderHistoryProvider>
          <CartProvider>
            <LikesProvider>
              <OverlayProvider>
                {children}
                <Toaster />
              </OverlayProvider>
            </LikesProvider>
          </CartProvider>
        </OrderHistoryProvider>
      </LocationProvider>
    </AuthProvider>
  </QueryClientProvider>
);

export default AppProviders;
