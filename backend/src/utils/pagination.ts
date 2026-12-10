export interface PaginationParams {
  page: number;
  limit: number;
  skip: number;
  hasPagination: boolean;
}

export interface PaginationMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  hasMore: boolean;
}

export function parsePagination(
  query: Record<string, unknown>,
  defaultLimit = 10,
  maxLimit = 100
): PaginationParams {
  const hasPagination =
    query.page !== undefined ||
    query.limit !== undefined ||
    query.pageSize !== undefined;
  const rawPage = Number(query.page || 1);
  const rawLimit = Number(query.limit ?? query.pageSize ?? defaultLimit);
  const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;
  const limit = Number.isFinite(rawLimit) && rawLimit >= 1
    ? Math.min(maxLimit, Math.floor(rawLimit))
    : defaultLimit;

  return {
    page,
    limit,
    skip: (page - 1) * limit,
    hasPagination,
  };
}

export function buildPaginationMeta(
  total: number,
  page: number,
  limit: number
): PaginationMeta {
  const safeLimit = Math.max(1, limit);
  const totalPages = Math.max(1, Math.ceil(total / safeLimit));
  return {
    total,
    page,
    limit: safeLimit,
    totalPages,
    hasMore: page * safeLimit < total,
  };
}
