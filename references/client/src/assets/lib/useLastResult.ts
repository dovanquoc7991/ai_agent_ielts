import { api } from "@/assets/lib/api";
import { useQuery } from "@tanstack/react-query";

export function useLastResult(
  sectionId: number,
  options?: { enabled?: boolean }
) {
  return useQuery({
    queryKey: ["lastResult", sectionId],
    queryFn: () => api.getLastResult(sectionId),
    enabled: (options?.enabled ?? true) && !!sectionId,
  });
}


