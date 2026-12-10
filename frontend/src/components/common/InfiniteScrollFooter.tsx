import React, { useEffect, useRef } from 'react';
import { Loader2 } from 'lucide-react';

interface InfiniteScrollFooterProps {
  loadedCount: number;
  totalCount: number;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  onLoadMore: () => void;
  itemLabel?: string;
}

export const InfiniteScrollFooter: React.FC<InfiniteScrollFooterProps> = ({
  loadedCount,
  totalCount,
  hasNextPage,
  isFetchingNextPage,
  onLoadMore,
  itemLabel = 'records',
}) => {
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !hasNextPage || isFetchingNextPage) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && hasNextPage && !isFetchingNextPage) {
          onLoadMore();
        }
      },
      { rootMargin: '120px' }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, onLoadMore]);

  return (
    <div className="px-6 py-3 border-t border-slate-800/80 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-400 bg-slate-950/40">
      <span>
        Showing {loadedCount} of {totalCount} {itemLabel}
      </span>

      <div ref={sentinelRef} className="flex items-center gap-3">
        {isFetchingNextPage ? (
          <span className="inline-flex items-center gap-1.5 text-brand-300">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            Loading more...
          </span>
        ) : hasNextPage ? (
          <button
            type="button"
            onClick={onLoadMore}
            className="px-3 py-1 rounded-md bg-slate-800 text-slate-200 hover:bg-slate-700 transition font-medium"
          >
            Load more
          </button>
        ) : totalCount > 0 ? (
          <span className="text-slate-500">All {totalCount} {itemLabel} loaded</span>
        ) : null}
      </div>
    </div>
  );
};
