import { api } from "@/assets/lib/api";
import { useQuery } from "@tanstack/react-query";

export interface ResultAttempt {
  id: number;
  correctCount: number;
  total: number;
  answers?: Record<string, unknown> | null;
  createdAt?: string | null;
}

export function useResultHistory(
  sectionId: number,
  options?: { enabled?: boolean }
) {
  return useQuery<ResultAttempt[]>({
    queryKey: ["resultHistory", sectionId],
    queryFn: async () => {
      const data = await api.getResultHistory(sectionId);
      return Array.isArray(data) ? (data as ResultAttempt[]) : [];
    },
    enabled: (options?.enabled ?? true) && !!sectionId,
  });
}

