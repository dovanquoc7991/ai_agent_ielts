import { useQuery } from "@tanstack/react-query";
import { api } from "@/assets/lib/api";
import { TOKEN_KEY } from "./queryClient";

export function useAuth() {
  const hasToken = !!(sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY));
  const { data: user, isLoading, isError } = useQuery({
    queryKey: [api.me()],
    enabled: hasToken,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

  return { user, isLoading, isAuthenticated: !!user && !isError };
}
