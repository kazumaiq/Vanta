import type {
  AuditLog,
  AuthSession,
  ConnectionEvent,
  Device,
  DeviceMetricsPoint,
  DeviceSession,
  FilesListResponse,
  MetricsRange,
  PairingCodeResponse,
  Transfer,
  User,
} from "@vanta/contracts";
import type { IceServer, SessionKind } from "@vanta/protocol";

export class ApiError extends Error {
  status: number;
  code: string;
  issues?: Array<{ path: string; message: string }>;

  constructor(
    status: number,
    code: string,
    message: string,
    issues?: Array<{ path: string; message: string }>,
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.issues = issues;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    credentials: "include",
    ...init,
    headers: {
      ...(init?.body && !(init.body instanceof ArrayBuffer) && !(init.body instanceof Blob)
        ? { "Content-Type": "application/json" }
        : {}),
      ...init?.headers,
    },
  });

  if (res.status === 204) return undefined as T;

  const isJson = res.headers.get("content-type")?.includes("application/json");
  const data = isJson ? ((await res.json()) as unknown) : null;

  if (!res.ok) {
    const err = (
      data as {
        error?: {
          code?: string;
          message?: string;
          issues?: Array<{ path: string; message: string }>;
        };
      } | null
    )?.error;
    throw new ApiError(
      res.status,
      err?.code ?? "http_error",
      err?.message ?? `Request failed (${res.status})`,
      err?.issues,
    );
  }
  return data as T;
}

export const api = {
  // Auth
  authProviders: () => request<{ google: boolean; email: boolean }>("/api/v1/auth/providers"),
  me: () => request<{ user: User }>("/api/v1/auth/me"),
  register: (body: { email: string; name: string; password: string }) =>
    request<{ user: User }>("/api/v1/auth/register", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  login: (body: { email: string; password: string }) =>
    request<{ user: User }>("/api/v1/auth/login", { method: "POST", body: JSON.stringify(body) }),
  logout: () => request<void>("/api/v1/auth/logout", { method: "POST" }),

  // Account & Security
  updateAccount: (body: { name: string }) =>
    request<{ user: User }>("/api/v1/account", { method: "PATCH", body: JSON.stringify(body) }),
  changePassword: (body: { currentPassword: string; newPassword: string }) =>
    request<void>("/api/v1/account/password", { method: "POST", body: JSON.stringify(body) }),
  deleteAccount: (body: { password: string }) =>
    request<void>("/api/v1/account", { method: "DELETE", body: JSON.stringify(body) }),
  listAuthSessions: () => request<{ sessions: AuthSession[] }>("/api/v1/security/sessions"),
  revokeAuthSession: (id: string) =>
    request<void>(`/api/v1/security/sessions/${encodeURIComponent(id)}`, { method: "DELETE" }),
  listAuditLogs: (limit = 50) =>
    request<{ logs: AuditLog[] }>(`/api/v1/security/audit?limit=${limit}`),

  // Devices
  listDevices: () => request<{ devices: Device[] }>("/api/v1/devices"),
  getDevice: (id: string) => request<{ device: Device }>(`/api/v1/devices/${id}`),
  renameDevice: (id: string, name: string) =>
    request<{ id: string; name: string }>(`/api/v1/devices/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ name }),
    }),
  unpairDevice: (id: string) => request<void>(`/api/v1/devices/${id}`, { method: "DELETE" }),
  createPairingCode: () => request<PairingCodeResponse>("/api/v1/devices/pair", { method: "POST" }),
  getDeviceMetrics: (id: string, range: MetricsRange) =>
    request<{ range: string; bucketSec: number; points: DeviceMetricsPoint[] }>(
      `/api/v1/devices/${id}/metrics?range=${range}`,
    ),
  getDeviceHistory: (id: string, cursor?: string) =>
    request<{ events: ConnectionEvent[]; nextCursor: string | null }>(
      `/api/v1/devices/${id}/history${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`,
    ),
  getAllHistory: (cursor?: string) =>
    request<{ events: ConnectionEvent[]; nextCursor: string | null }>(
      `/api/v1/history${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`,
    ),

  // Sessions
  createSession: (deviceId: string, kind: SessionKind) =>
    request<{ session: DeviceSession; iceServers: IceServer[] }>("/api/v1/sessions", {
      method: "POST",
      body: JSON.stringify({ deviceId, kind }),
    }),
  getSession: (id: string) => request<{ session: DeviceSession }>(`/api/v1/sessions/${id}`),
  endSession: (id: string) => request<void>(`/api/v1/sessions/${id}`, { method: "DELETE" }),

  // Files
  filesList: (body: { deviceId: string; sessionId: string; path: string }) =>
    request<FilesListResponse>("/api/v1/files/list", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  filesMkdir: (body: { deviceId: string; sessionId: string; path: string }) =>
    request<{ path: string }>("/api/v1/files/mkdir", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  filesRename: (body: { deviceId: string; sessionId: string; path: string; newName: string }) =>
    request<{ path: string }>("/api/v1/files/rename", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  filesDelete: (body: { deviceId: string; sessionId: string; path: string; recursive?: boolean }) =>
    request<{ deleted: boolean }>("/api/v1/files/delete", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  filesStartDownload: (body: { deviceId: string; sessionId: string; path: string }) =>
    request<{ transfer: Transfer }>("/api/v1/files/download", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  filesStartUpload: (body: {
    deviceId: string;
    sessionId: string;
    path: string;
    name: string;
    size: number;
  }) =>
    request<{ transfer: Transfer }>("/api/v1/files/upload", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  filesUploadPart: (transferId: string, partNumber: number, chunk: Blob) =>
    request<{ partNumber: number; received: number }>(
      `/api/v1/files/transfers/${transferId}/parts/${partNumber}`,
      { method: "PUT", body: chunk },
    ),
  filesCompleteUpload: (transferId: string) =>
    request<{ transfer: Transfer }>(`/api/v1/files/transfers/${transferId}/complete`, {
      method: "POST",
    }),
  filesGetTransfer: (transferId: string) =>
    request<{ transfer: Transfer }>(`/api/v1/files/transfers/${transferId}`),
  filesCancelTransfer: (transferId: string) =>
    request<void>(`/api/v1/files/transfers/${transferId}`, { method: "DELETE" }),
};
