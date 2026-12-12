import React, { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  ArrowLeft,
  ChevronRight,
  Download,
  File as FileIcon,
  Folder,
  FolderPlus,
  Pencil,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import type { FileEntry, Transfer } from "@vanta/contracts";
import { TRANSFER_PART_SIZE } from "@vanta/protocol";
import { formatBytes, formatRelativeTime } from "@vanta/shared";
import { ApiError, api } from "../lib/api.ts";
import { useUiStore } from "../store/ui.ts";
import { Badge, Button, Card, EmptyState, Input, Modal } from "../components/ui.tsx";

export default function FileManagerPage() {
  const { id = "" } = useParams();
  const { pushToast } = useUiStore();

  const deviceQuery = useQuery({
    queryKey: ["device", id],
    queryFn: () => api.getDevice(id),
    enabled: Boolean(id),
  });

  const [sessionId, setSessionId] = useState<string | null>(null);
  const [sessionState, setSessionState] = useState<"idle" | "pending" | "active" | "denied">(
    "idle",
  );
  const [currentPath, setCurrentPath] = useState<string>("");
  const [roots, setRoots] = useState<Array<{ id: string; name: string }>>([]);
  const [entries, setEntries] = useState<FileEntry[]>([]);
  const [loading, setLoading] = useState(false);

  const [mkdirOpen, setMkdirOpen] = useState(false);
  const [folderName, setFolderName] = useState("");
  const [renameTarget, setRenameTarget] = useState<FileEntry | null>(null);
  const [renameVal, setRenameVal] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<FileEntry | null>(null);
  const [activeTransfer, setActiveTransfer] = useState<Transfer | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const listParentRef = useRef<HTMLDivElement | null>(null);

  const rowVirtualizer = useVirtualizer({
    count: entries.length,
    getScrollElement: () => listParentRef.current,
    estimateSize: () => 52,
    overscan: 8,
  });

  const loadPath = async (sid: string, path: string) => {
    setLoading(true);
    try {
      const res = await api.filesList({ deviceId: id, sessionId: sid, path });
      setCurrentPath(path);
      if (path === "") {
        setRoots(res.roots ?? []);
        setEntries([]);
      } else {
        setEntries(res.entries ?? []);
      }
    } catch (err) {
      pushToast({
        title: "Failed to read folder",
        description: err instanceof ApiError ? err.message : undefined,
        tone: "danger",
      });
    } finally {
      setLoading(false);
    }
  };

  const requestFileSession = async () => {
    try {
      setSessionState("pending");
      const { session } = await api.createSession(id, "files");
      setSessionId(session.id);

      // Poll until accepted/denied (also receives live updates via dashboard WS).
      const poll = setInterval(async () => {
        try {
          const { session: latest } = await api.getSession(session.id);
          if (latest.status === "active") {
            clearInterval(poll);
            setSessionState("active");
            await loadPath(session.id, "");
          } else if (
            latest.status === "denied" ||
            latest.status === "ended" ||
            latest.status === "expired"
          ) {
            clearInterval(poll);
            setSessionState("denied");
          }
        } catch {
          clearInterval(poll);
        }
      }, 1500);
    } catch (err) {
      setSessionState("idle");
      pushToast({
        title: "File access unavailable",
        description: err instanceof ApiError ? err.message : undefined,
        tone: "danger",
      });
    }
  };

  useEffect(() => {
    return () => {
      if (sessionId) void api.endSession(sessionId).catch(() => {});
    };
  }, [sessionId]);

  const joinPath = (base: string, name: string) => (base ? `${base}/${name}` : name);

  const handleUpload = async (file: File) => {
    if (!sessionId || !currentPath) return;
    try {
      const { transfer } = await api.filesStartUpload({
        deviceId: id,
        sessionId,
        path: currentPath,
        name: file.name,
        size: file.size,
      });
      setActiveTransfer(transfer);

      const totalParts = Math.max(1, Math.ceil(file.size / TRANSFER_PART_SIZE));
      let uploaded = 0;
      for (let part = 1; part <= totalParts; part++) {
        const start = (part - 1) * TRANSFER_PART_SIZE;
        const chunk = file.slice(start, start + TRANSFER_PART_SIZE);
        await api.filesUploadPart(transfer.id, part, chunk);
        uploaded += chunk.size;
        setActiveTransfer((t) => (t ? { ...t, bytesTransferred: uploaded } : t));
      }

      const { transfer: completed } = await api.filesCompleteUpload(transfer.id);
      setActiveTransfer(completed);
      pushToast({ title: `Uploaded ${file.name}`, tone: "success" });
      await loadPath(sessionId, currentPath);
    } catch (err) {
      pushToast({
        title: "Upload failed",
        description: err instanceof ApiError ? err.message : undefined,
        tone: "danger",
      });
    }
  };

  const handleDownload = async (entry: FileEntry) => {
    if (!sessionId) return;
    try {
      const { transfer } = await api.filesStartDownload({
        deviceId: id,
        sessionId,
        path: joinPath(currentPath, entry.name),
      });
      setActiveTransfer(transfer);

      const poll = setInterval(async () => {
        try {
          const { transfer: latest } = await api.filesGetTransfer(transfer.id);
          setActiveTransfer(latest);
          if (latest.status === "ready" && latest.downloadUrl) {
            clearInterval(poll);
            window.location.href = latest.downloadUrl;
          } else if (latest.status === "failed" || latest.status === "cancelled") {
            clearInterval(poll);
            pushToast({
              title: "Download failed",
              description: latest.error ?? undefined,
              tone: "danger",
            });
          }
        } catch {
          clearInterval(poll);
        }
      }, 1200);
    } catch (err) {
      pushToast({
        title: "Download failed",
        description: err instanceof ApiError ? err.message : undefined,
        tone: "danger",
      });
    }
  };

  const breadcrumbs = currentPath ? currentPath.split("/") : [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            to={`/devices/${id}`}
            className="inline-flex items-center gap-1.5 text-xs text-[#a1a1aa] hover:text-[#f4f4f6]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {deviceQuery.data?.device.name ?? "Device"}
          </Link>
          <div className="flex items-center gap-2.5 mt-0.5">
            <h1 className="text-lg font-semibold">File Manager</h1>
            <Badge tone={sessionState === "active" ? "online" : "neutral"}>{sessionState}</Badge>
          </div>
        </div>

        {sessionState === "active" && currentPath && (
          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleUpload(f);
                e.target.value = "";
              }}
            />
            <Button variant="secondary" size="sm" onClick={() => setMkdirOpen(true)}>
              <FolderPlus className="h-3.5 w-3.5" />
              New Folder
            </Button>
            <Button variant="primary" size="sm" onClick={() => fileInputRef.current?.click()}>
              <Upload className="h-3.5 w-3.5" />
              Upload
            </Button>
          </div>
        )}
      </div>

      {activeTransfer && (
        <Card className="p-4 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs font-medium truncate">
              {activeTransfer.direction === "upload" ? "Uploading" : "Downloading"}{" "}
              {activeTransfer.name}
            </p>
            <p className="text-[11px] text-[#a1a1aa]">
              {activeTransfer.status} · {formatBytes(activeTransfer.bytesTransferred)}
              {activeTransfer.size ? ` / ${formatBytes(activeTransfer.size)}` : ""}
            </p>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={async () => {
              await api.filesCancelTransfer(activeTransfer.id).catch(() => {});
              setActiveTransfer(null);
            }}
          >
            <X className="h-3.5 w-3.5" />
          </Button>
        </Card>
      )}

      {sessionState !== "active" ? (
        <EmptyState
          icon={<ShieldCheck className="h-5 w-5" />}
          title={
            sessionState === "pending"
              ? "Waiting for approval on Windows…"
              : sessionState === "denied"
                ? "File access session was declined"
                : "Start an authorized file session"
          }
          description="Only folders explicitly approved in the VANTA Windows Agent are accessible. Path traversal and system directories are blocked on the device."
          action={
            sessionState !== "pending" ? (
              <Button variant="primary" onClick={requestFileSession}>
                Request File Access
              </Button>
            ) : undefined
          }
        />
      ) : (
        <Card className="overflow-hidden">
          {/* Breadcrumbs */}
          <div className="px-4 py-3 border-b border-[#1f1f27] flex items-center gap-1.5 text-xs overflow-x-auto">
            <button
              type="button"
              onClick={() => sessionId && loadPath(sessionId, "")}
              className="text-[#a1a1aa] hover:text-[#f4f4f6] font-medium"
            >
              Approved Folders
            </button>
            {breadcrumbs.map((seg, i) => {
              const target = breadcrumbs.slice(0, i + 1).join("/");
              return (
                <React.Fragment key={target}>
                  <ChevronRight className="h-3.5 w-3.5 text-[#52525b] shrink-0" />
                  <button
                    type="button"
                    onClick={() => sessionId && loadPath(sessionId, target)}
                    className="text-[#e4e4e7] hover:text-violet-300 truncate max-w-[180px]"
                  >
                    {seg}
                  </button>
                </React.Fragment>
              );
            })}
          </div>

          {loading ? (
            <div className="p-8 text-center text-xs text-[#a1a1aa]">Loading directory…</div>
          ) : currentPath === "" ? (
            roots.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#a1a1aa]">
                No folders are approved in the Windows Agent yet. Add an approved folder in VANTA
                Settings on your PC.
              </div>
            ) : (
              <div className="divide-y divide-[#1d1d24]">
                {roots.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => sessionId && loadPath(sessionId, r.id)}
                    className="w-full px-4 py-3.5 flex items-center justify-between hover:bg-[#17171d] transition-colors text-left"
                  >
                    <div className="flex items-center gap-3">
                      <Folder className="h-4 w-4 text-violet-400" />
                      <span className="text-sm font-medium">{r.name}</span>
                    </div>
                    <ChevronRight className="h-4 w-4 text-[#52525b]" />
                  </button>
                ))}
              </div>
            )
          ) : entries.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#a1a1aa]">This folder is empty.</div>
          ) : (
            <div ref={listParentRef} className="max-h-[60vh] overflow-auto">
              <div style={{ height: `${rowVirtualizer.getTotalSize()}px`, position: "relative" }}>
                {rowVirtualizer.getVirtualItems().map((vRow) => {
                  const entry = entries[vRow.index]!;
                  return (
                    <div
                      key={entry.name}
                      style={{
                        position: "absolute",
                        top: 0,
                        left: 0,
                        width: "100%",
                        transform: `translateY(${vRow.start}px)`,
                      }}
                      className="h-[52px] px-4 border-b border-[#1b1b22] flex items-center justify-between gap-3 hover:bg-[#16161c]"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          entry.type === "dir" &&
                          sessionId &&
                          loadPath(sessionId, joinPath(currentPath, entry.name))
                        }
                        className="flex items-center gap-3 min-w-0 flex-1 text-left"
                      >
                        {entry.type === "dir" ? (
                          <Folder className="h-4 w-4 text-violet-400 shrink-0" />
                        ) : (
                          <FileIcon className="h-4 w-4 text-[#71717a] shrink-0" />
                        )}
                        <span className="text-sm truncate">{entry.name}</span>
                      </button>

                      <div className="flex items-center gap-3 shrink-0">
                        <span className="hidden sm:inline text-xs font-mono text-[#71717a]">
                          {entry.type === "file" ? formatBytes(entry.size) : "Folder"}
                        </span>
                        <span className="hidden md:inline text-xs text-[#71717a]">
                          {formatRelativeTime(entry.modifiedAt)}
                        </span>
                        {entry.type === "file" && (
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={`Download ${entry.name}`}
                            onClick={() => void handleDownload(entry)}
                          >
                            <Download className="h-3.5 w-3.5" />
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`Rename ${entry.name}`}
                          onClick={() => {
                            setRenameTarget(entry);
                            setRenameVal(entry.name);
                          }}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`Delete ${entry.name}`}
                          onClick={() => setDeleteTarget(entry)}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-red-400" />
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </Card>
      )}

      <Modal open={mkdirOpen} onClose={() => setMkdirOpen(false)} title="Create Folder">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!sessionId || !folderName.trim()) return;
            await api.filesMkdir({
              deviceId: id,
              sessionId,
              path: joinPath(currentPath, folderName.trim()),
            });
            setFolderName("");
            setMkdirOpen(false);
            await loadPath(sessionId, currentPath);
          }}
          className="space-y-4"
        >
          <Input
            label="Folder name"
            value={folderName}
            onChange={(e) => setFolderName(e.target.value)}
            required
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setMkdirOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary">
              Create
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(renameTarget)}
        onClose={() => setRenameTarget(null)}
        title={`Rename ${renameTarget?.name ?? ""}`}
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!sessionId || !renameTarget || !renameVal.trim()) return;
            await api.filesRename({
              deviceId: id,
              sessionId,
              path: joinPath(currentPath, renameTarget.name),
              newName: renameVal.trim(),
            });
            setRenameTarget(null);
            await loadPath(sessionId, currentPath);
          }}
          className="space-y-4"
        >
          <Input
            label="New name"
            value={renameVal}
            onChange={(e) => setRenameVal(e.target.value)}
            required
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setRenameTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary">
              Rename
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Confirm Deletion"
        description={`Permanently delete "${deleteTarget?.name}" from this Windows device?`}
      >
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setDeleteTarget(null)}>
            Cancel
          </Button>
          <Button
            variant="danger"
            onClick={async () => {
              if (!sessionId || !deleteTarget) return;
              await api.filesDelete({
                deviceId: id,
                sessionId,
                path: joinPath(currentPath, deleteTarget.name),
                recursive: false,
              });
              setDeleteTarget(null);
              await loadPath(sessionId, currentPath);
            }}
          >
            Delete
          </Button>
        </div>
      </Modal>
    </div>
  );
}
