import { useQuery } from '@tanstack/react-query';
import { fetchUsersList, User } from '../../services/api';
import { useAuth } from '../../context/AuthContext';

export const EMPLOYEES_QUERY_KEY = ['employees-directory'] as const;

export function useEmployees() {
  const { user } = useAuth();
  const canViewUsers = Boolean(user?.permissions?.includes('users.view'));

  const query = useQuery<User[]>({
    queryKey: EMPLOYEES_QUERY_KEY,
    queryFn: () => fetchUsersList(),
    enabled: canViewUsers,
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
