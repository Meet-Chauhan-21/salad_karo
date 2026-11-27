import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { API_ENDPOINTS, ApiError, apiJson } from '@/lib/api';
import type { Kitchen } from '@/contexts/AdminDataContext';

/** The logged-in kitchen partner's own kitchen (+ live stats). Disabled for other roles. */
export const useMyKitchen = (enabled: boolean) => {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: ['my-kitchen'],
    queryFn: async () => (await apiJson<{ kitchen: Kitchen }>(API_ENDPOINTS.MY_KITCHEN)).kitchen,
    enabled,
    staleTime: 30 * 1000,
    refetchInterval: enabled ? 60 * 1000 : false,
  });

  const update = useMutation({
    mutationFn: (body: { isAccepting?: boolean; phone?: string }) =>
      apiJson<{ kitchen: Kitchen; message: string }>(API_ENDPOINTS.MY_KITCHEN, { method: 'PATCH', body }),
    onSuccess: (data) => {
      qc.setQueryData(['my-kitchen'], (old: Kitchen | undefined) => ({ ...(old || {}), ...data.kitchen, stats: old?.stats || data.kitchen.stats }) as Kitchen);
      toast.success(data.message);
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : 'Could not update your kitchen'),
  });

  return { kitchen: query.data, loading: query.isLoading, refetch: query.refetch, update: update.mutate, updating: update.isPending };
};
