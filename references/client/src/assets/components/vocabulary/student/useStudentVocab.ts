// Query keys + optimistic mutations shared by the student Vocabulary pages.
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/assets/hooks/use-toast";
import { libraryApi } from "@/assets/lib/vocabulary/api";
import type { Paginated, Vocabulary, VocabularyDetail } from "@/assets/lib/vocabulary/types";

export const LIBRARY_LIST_KEY = ["vocab-library", "list"] as const;
export const LIBRARY_TOPICS_KEY = ["vocab-library", "topics"] as const;
export const libraryDetailKey = (id: number) => ["vocab-library", "detail", id] as const;
/** Root key: invalidating it refreshes every student vocabulary query. */
export const LIBRARY_ROOT_KEY = ["vocab-library"] as const;

/** sessionStorage key holding the last library query string (for the detail page's back link). */
export const LIBRARY_SEARCH_STORAGE_KEY = "vocab-library-last-search";

export type VocabStatePatch = { is_learned?: boolean; is_favorite?: boolean };

type StateContext = {
  lists: Array<[readonly unknown[], Paginated<Vocabulary> | undefined]>;
  detail: VocabularyDetail | undefined;
};

const errorMessage = (err: unknown) => (err instanceof Error && err.message ? err.message : "Please try again.");

/** Learned / favourite toggle for a vocabulary item. Patches list + detail caches optimistically. */
export function useVocabStateMutation() {
  const qc = useQueryClient();
  const { toast } = useToast();

  const apply = (id: number, patch: VocabStatePatch) => {
    qc.setQueriesData<Paginated<Vocabulary>>({ queryKey: LIBRARY_LIST_KEY }, (old) =>
      old ? { ...old, data: old.data.map((v) => (v.id === id ? { ...v, ...patch } : v)) } : old
    );
    qc.setQueryData<VocabularyDetail>(libraryDetailKey(id), (old) => (old ? { ...old, ...patch } : old));
  };

  return useMutation<{ is_learned: boolean; is_favorite: boolean }, Error, { id: number; patch: VocabStatePatch }, StateContext>({
    mutationFn: ({ id, patch }) => libraryApi.setState(id, patch),
    onMutate: async ({ id, patch }) => {
      await Promise.all([
        qc.cancelQueries({ queryKey: LIBRARY_LIST_KEY }),
        qc.cancelQueries({ queryKey: libraryDetailKey(id) }),
      ]);
      const ctx: StateContext = {
        lists: qc.getQueriesData<Paginated<Vocabulary>>({ queryKey: LIBRARY_LIST_KEY }),
        detail: qc.getQueryData<VocabularyDetail>(libraryDetailKey(id)),
      };
      apply(id, patch);
      return ctx;
    },
    onError: (err, { id }, ctx) => {
      if (ctx) {
        ctx.lists.forEach(([key, data]) => qc.setQueryData(key, data));
        qc.setQueryData(libraryDetailKey(id), ctx.detail);
      }
      toast({ variant: "destructive", title: "Could not save your progress", description: errorMessage(err) });
    },
    onSuccess: (res, { id }) => {
      apply(id, { is_learned: res.is_learned, is_favorite: res.is_favorite });
      // Mark other lists stale (e.g. "Learned" filter) without yanking the item out of the visible one.
      qc.invalidateQueries({ queryKey: LIBRARY_LIST_KEY, refetchType: "none" });
    },
  });
}

/** Favourite toggle for a single example sentence on the detail page. */
export function useExampleFavoriteMutation(vocabId: number) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const key = libraryDetailKey(vocabId);

  const apply = (exampleId: number, isFavorite: boolean) =>
    qc.setQueryData<VocabularyDetail>(key, (old) =>
      old ? { ...old, examples: old.examples.map((e) => (e.id === exampleId ? { ...e, is_favorite: isFavorite } : e)) } : old
    );

  return useMutation<{ is_favorite: boolean }, Error, { exampleId: number; isFavorite: boolean }, VocabularyDetail | undefined>({
    mutationFn: ({ exampleId, isFavorite }) => libraryApi.setExampleFavorite(exampleId, isFavorite),
    onMutate: async ({ exampleId, isFavorite }) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<VocabularyDetail>(key);
      apply(exampleId, isFavorite);
      return prev;
    },
    onError: (err, _vars, prev) => {
      qc.setQueryData(key, prev);
      toast({ variant: "destructive", title: "Could not update this example", description: errorMessage(err) });
    },
    onSuccess: (res, { exampleId }) => apply(exampleId, res.is_favorite),
  });
}

export const errorStatus = (err: unknown): number | undefined =>
  typeof err === "object" && err !== null && "status" in err && typeof (err as { status: unknown }).status === "number"
    ? (err as { status: number }).status
    : undefined;

/** Don't retry 404s; retry other failures once. */
export const retryUnlessNotFound = (failureCount: number, err: unknown) => errorStatus(err) !== 404 && failureCount < 1;
