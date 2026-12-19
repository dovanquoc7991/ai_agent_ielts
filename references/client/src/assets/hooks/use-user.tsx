import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@lib/api";
import { User, Stat, TestList, PartList } from "@/assets/types/data-type"

export function me() {
  const hasToken = Boolean(sessionStorage.getItem("auth_token") || localStorage.getItem("auth_token"));
  return useQuery<User>({
    queryKey: ['me'],
    queryFn: async () => {
      const { apiRequest } = await import("@/assets/lib/queryClient");
      const url = api.me(); // ví dụ '/api/me'
      return apiRequest("GET", url); // thực sự gọi API
    },
    enabled: hasToken,
    staleTime: 5 * 60 * 1000, // 5 minutes
  });
}


export function useStats() {
  return useQuery<Stat>({
    queryKey: [api.getStats()],
    staleTime: 2 * 60 * 1000, // 2 minutes
  });
}

export function useTestList(type: string) {
  return useQuery<TestList>({
    queryKey: [type === 'Reading'? api.getReadingList() : api.getListeningList()],
    staleTime: 5 * 60 * 1000, // 5 minutes
  });
}

export function usePartList(id: number, type: string) {
  return useQuery<PartList>({
    queryKey: [type === 'Reading'? api.getReadingPartList(id) : api.getListeningPartList(id)],
    staleTime: 5 * 60 * 1000, // 5 minutes
  });
} 

export function usePartListByType(type: string, options?: { lite?: boolean; enabled?: boolean }) {
  const lite = Boolean(options?.lite);
  return useQuery<PartList>({
    // "lite" nằm cuối key để invalidateQueries(["part-list-by-type", type]) vẫn khớp theo prefix.
    queryKey: lite ? ["part-list-by-type", type, "lite"] : ["part-list-by-type", type],
    queryFn: async () => {
      let url;
      if(type === "Reading"){
        url = api.getReadingPartListByType();
      } else if(type === "Listening"){
        url = api.getListeningPartListByType();
      } else if(type === "Writing") {
        url = api.getWritingPartListByType();
      } else{
        url = api.getSpeakingPartListByType();
      }
      const { apiRequest } = await import("@/assets/lib/queryClient");
      return apiRequest("GET", lite ? `${url}?lite=1` : url);
    },
    staleTime: 5 * 60 * 1000,
    enabled: options?.enabled ?? true,
  });
}

export function useDeleteExam() {
  return useMutation({
    mutationFn: (id: number) => api.deleteExam(id),
  });
}

export function useSaveResult() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      sectionID,
      correctCount,
      total,
      answers,
      token,
    }: {
      sectionID: number;
      correctCount: number;
      total: number;
      answers?: Record<string, string | string[] | Record<string, string>>;
      token?: string | null;
    }) => {
      const { apiRequest } = await import("@/assets/lib/queryClient");
      return apiRequest(
        "POST",
        "/api/user/save-result",
        { sectionID, correctCount, total, answers },
        token
      );
    },
    onSuccess: (_data, variables) => {
      // Invalidate lastResult query để TestCard tự fetch lại
      queryClient.invalidateQueries({ queryKey: ["lastResult", variables.sectionID] });
      queryClient.invalidateQueries({ queryKey: ["resultHistory", variables.sectionID] });
    },
  });
}

export function useDeleteResultAttempt() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      attemptId,
      sectionID,
      token,
    }: {
      attemptId: number;
      sectionID: number;
      token?: string | null;
    }) => {
      const { apiRequest } = await import("@/assets/lib/queryClient");
      return apiRequest("DELETE", `/api/user/results/${attemptId}`, undefined, token);
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ["lastResult", variables.sectionID] });
      queryClient.invalidateQueries({ queryKey: ["resultHistory", variables.sectionID] });
    },
  });
}

export function useSaveFullTestResult() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      fullTestId,
      score,
      token,
    }: {
      fullTestId: number;
      score: number;
      token?: string | null;
    }) => {
      const { apiRequest } = await import("@/assets/lib/queryClient");
      return apiRequest(
        "POST",
        "/api/user/save-full-test-result",
        { full_test_id: fullTestId, score },
        token
      );
    },
    onSuccess: (_data, variables) => {
      // Invalidate lastResult query để TestCard tự fetch lại
      queryClient.invalidateQueries({ queryKey: ["latestFullTestResult", variables.fullTestId] });
    },
  });
}

export function useFeedbacks() {
  return useQuery({
    queryKey: ['feedbacks'],
    queryFn: () => api.getFeedbacks(),
  });
}
