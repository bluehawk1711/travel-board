import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { api } from '@/lib/api';
import { hapticFeedback } from '@/lib/haptics';
import { queryKeys } from '@/lib/query-keys';
import type { ReactionSummary, ReactionTarget } from '@/lib/types';

export const EMPTY_REACTIONS: ReactionSummary = { counts: [], mine: [] };

type ReactionMap = Record<string, ReactionSummary>;

/** Stable cache key for a set of target ids (order-independent). */
function reactionKey(targetType: ReactionTarget, ids: string[]): string {
  return `${targetType}:${[...ids].sort().join(',')}`;
}

/**
 * One request per screen: summaries for every visible target of one type.
 * Toggles patch every cached batch in place (see `useToggleReaction`), so the
 * bars stay in sync without refetching.
 */
export function useReactionsMap(
  targetType: ReactionTarget,
  targetIds: string[],
) {
  const ids = useMemo(
    () => [...new Set(targetIds.filter(Boolean))].slice(0, 50),
    [targetIds],
  );
  return useQuery({
    queryKey: queryKeys.reactions(reactionKey(targetType, ids)),
    queryFn: async () => (await api.getReactions(targetType, ids)).reactions,
    enabled: ids.length > 0,
    staleTime: 60_000,
  });
}

function applyOptimistic(
  summary: ReactionSummary | undefined,
  emoji: string,
): ReactionSummary {
  const current = summary ?? EMPTY_REACTIONS;
  const has = current.mine.includes(emoji);
  const counts = current.counts.map((entry) => ({ ...entry }));
  const entry = counts.find((item) => item.emoji === emoji);
  if (has) {
    if (entry) entry.count -= 1;
    return {
      counts: counts.filter((item) => item.count > 0),
      mine: current.mine.filter((item) => item !== emoji),
    };
  }
  if (entry) entry.count += 1;
  else counts.push({ emoji, count: 1 });
  return { counts, mine: [...current.mine, emoji] };
}

/**
 * Toggle a reaction optimistically across every cached batch. The server
 * response replaces the guess, so a failed request snaps back on error.
 */
export function useToggleReaction(targetType: ReactionTarget) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ targetId, emoji }: { targetId: string; emoji: string }) =>
      api.toggleReaction(targetType, targetId, emoji),
    onMutate: async ({ targetId, emoji }) => {
      hapticFeedback('selection');
      await queryClient.cancelQueries({ queryKey: queryKeys.reactions() });
      const snapshots = queryClient.getQueriesData<ReactionMap>({
        queryKey: queryKeys.reactions(),
      });
      queryClient.setQueriesData<ReactionMap>(
        { queryKey: queryKeys.reactions() },
        (current) =>
          current && current[targetId]
            ? {
                ...current,
                [targetId]: applyOptimistic(current[targetId], emoji),
              }
            : current,
      );
      return { snapshots };
    },
    onError: (_error, _variables, context) => {
      for (const [key, data] of context?.snapshots ?? []) {
        queryClient.setQueryData(key, data);
      }
    },
    onSuccess: (summary, { targetId }) => {
      queryClient.setQueriesData<ReactionMap>(
        { queryKey: queryKeys.reactions() },
        (current) =>
          current && current[targetId]
            ? { ...current, [targetId]: summary }
            : current,
      );
    },
  });
}
