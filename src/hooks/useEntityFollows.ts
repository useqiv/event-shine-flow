import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';
import { queryCache } from '@/lib/queryConfig';

export type FollowEntityType = 'contest' | 'event' | 'campaign';

export interface EntityFollow {
  id: string;
  user_id: string;
  entity_type: FollowEntityType;
  entity_id: string;
  created_at: string;
}

export const useIsFollowing = (entityType: FollowEntityType, entityId: string) => {
  const { user } = useAuth();

  return useQuery({
    queryKey: ['is-following', user?.id, entityType, entityId],
    queryFn: async () => {
      if (!user?.id || !entityId) return false;

      const { data, error } = await supabase
        .from('entity_follows')
        .select('id')
        .eq('user_id', user.id)
        .eq('entity_type', entityType)
        .eq('entity_id', entityId)
        .maybeSingle();

      if (error) throw error;
      return !!data;
    },
    enabled: !!user?.id && !!entityId,
  });
};

export const useFollowCount = (entityType: FollowEntityType, entityId: string) => {
  return useQuery({
    queryKey: ['follow-count', entityType, entityId],
    queryFn: async () => {
      if (!entityId) return 0;

      const { count, error } = await supabase
        .from('entity_follows')
        .select('id', { count: 'exact', head: true })
        .eq('entity_type', entityType)
        .eq('entity_id', entityId);

      if (error) throw error;
      return count ?? 0;
    },
    enabled: !!entityId,
    ...queryCache.semiStatic,
  });
};

export const useToggleFollow = () => {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation({
    mutationFn: async ({
      entityType,
      entityId,
      isFollowing,
    }: {
      entityType: FollowEntityType;
      entityId: string;
      isFollowing: boolean;
    }) => {
      if (!user?.id) throw new Error('Not authenticated');

      if (isFollowing) {
        const { error } = await supabase
          .from('entity_follows')
          .delete()
          .eq('user_id', user.id)
          .eq('entity_type', entityType)
          .eq('entity_id', entityId);

        if (error) throw error;
        return { action: 'unfollowed' as const };
      }

      const { error } = await supabase.from('entity_follows').insert({
        user_id: user.id,
        entity_type: entityType,
        entity_id: entityId,
      });

      if (error) throw error;
      return { action: 'followed' as const };
    },
    onSuccess: (result, { entityType, entityId }) => {
      queryClient.invalidateQueries({ queryKey: ['is-following', user?.id, entityType, entityId] });
      queryClient.invalidateQueries({ queryKey: ['follow-count', entityType, entityId] });
      queryClient.invalidateQueries({ queryKey: ['entity-follows'] });

      toast.success(result.action === 'followed' ? 'Following!' : 'Unfollowed');
    },
    onError: (error) => {
      toast.error('Failed to update follow');
      console.error(error);
    },
  });
};
