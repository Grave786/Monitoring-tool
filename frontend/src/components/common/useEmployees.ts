import { useQuery } from '@tanstack/react-query';
import { fetchUsersList, User } from '../../services/api';

export const EMPLOYEES_QUERY_KEY = ['employees-directory'] as const;

export function useEmployees() {
  const query = useQuery<User[]>({
    queryKey: EMPLOYEES_QUERY_KEY,
    queryFn: () => fetchUsersList(),
    staleTime: 5 * 60 * 1000,
  });

  return {
    employees: query.data ?? [],
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    refetch: query.refetch,
  };
}
