import React, { useRef } from "react";
import { useSearchParams } from "react-router";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useVirtualizer } from "@tanstack/react-virtual";
import { History as HistoryIcon } from "lucide-react";
import { formatRelativeTime } from "@vanta/shared";
import { api } from "../lib/api.ts";
import { Badge, Button, Card, EmptyState } from "../components/ui.tsx";

export default function ConnectionHistoryPage() {
  const [searchParams] = useSearchParams();
  const deviceFilter = searchParams.get("device");
  const parentRef = useRef<HTMLDivElement | null>(null);

  const query = useInfiniteQuery({
    queryKey: ["history", deviceFilter ?? "all"],
    queryFn: ({ pageParam }) =>
      deviceFilter ? api.getDeviceHistory(deviceFilter, pageParam) : api.getAllHistory(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });

  const events = query.data?.pages.flatMap((p) => p.events) ?? [];
  const virtualizer = useVirtualizer({
    count: events.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 56,
    overscan: 10,
  });

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Connection History</h1>
        <p className="mt-1 text-xs text-[#a1a1aa]">
          Chronological record of device connections, pairing events, and remote sessions.
        </p>
      </div>

      {query.isLoading ? (
        <div className="h-64 rounded-xl bg-[#111114] border border-[#222229] animate-pulse" />
      ) : events.length === 0 ? (
        <EmptyState
          icon={<HistoryIcon className="h-5 w-5" />}
          title="No connection events yet"
          description="Events appear here automatically when a Windows Agent pairs, connects, disconnects, or handles a remote session."
        />
      ) : (
        <Card className="overflow-hidden">
          <div ref={parentRef} className="max-h-[70vh] overflow-auto">
            <div style={{ height: `${virtualizer.getTotalSize()}px`, position: "relative" }}>
              {virtualizer.getVirtualItems().map((vRow) => {
                const ev = events[vRow.index]!;
                const tone =
                  ev.event.includes("connected") || ev.event.includes("accepted")
                    ? "online"
                    : ev.event.includes("denied")
                      ? "danger"
                      : "neutral";
                return (
                  <div
                    key={ev.id}
                    style={{
                      position: "absolute",
                      top: 0,
                      left: 0,
                      width: "100%",
                      transform: `translateY(${vRow.start}px)`,
                    }}
                    className="h-[56px] px-4 border-b border-[#1b1b22] flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Badge tone={tone}>{ev.event}</Badge>
                      <span className="text-xs font-medium text-[#e4e4e7] truncate">
                        {ev.deviceName ?? ev.deviceId.slice(0, 8)}
                      </span>
                      {ev.detail && (
                        <span className="hidden sm:inline text-xs text-[#71717a] truncate">
                          {ev.detail}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-4 shrink-0 text-xs text-[#71717a]">
                      {ev.ip && <span className="hidden md:inline font-mono">{ev.ip}</span>}
                      <span>{formatRelativeTime(ev.createdAt)}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {query.hasNextPage && (
            <div className="p-3 border-t border-[#1d1d25] text-center">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => query.fetchNextPage()}
                disabled={query.isFetchingNextPage}
              >
                {query.isFetchingNextPage ? "Loading…" : "Load older events"}
              </Button>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
