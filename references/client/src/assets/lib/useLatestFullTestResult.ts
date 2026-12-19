import { api } from "@/assets/lib/api";
import { useQuery } from "@tanstack/react-query";

export function useLatestFullTestResult(fullTestId: number | undefined) {
  return useQuery({
    queryKey: ["latestFullTestResult", fullTestId],
    queryFn: () => api.getLatestFullTestResult(fullTestId!),
    enabled: !!fullTestId,
  });
}