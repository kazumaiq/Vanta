import type { DeviceHub, UserHub } from "@vanta/realtime";

export interface Env {
  DB: D1Database;
  FILES: R2Bucket;
  DEVICE_HUB: DurableObjectNamespace<DeviceHub>;
  USER_HUB: DurableObjectNamespace<UserHub>;
  APP_ENV?: string;
  APP_ORIGIN?: string;
  STUN_URLS?: string;
  TURN_URLS?: string;
  TURN_SHARED_SECRET?: string;
  TURN_USERNAME?: string;
  TURN_CREDENTIAL?: string;
  TRANSFER_SIGNING_SECRET?: string;
  SESSION_TTL_DAYS?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
}

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  createdAt: number;
  sessionId: string;
}

export interface AuthDevice {
  deviceId: string;
  userId: string;
  credentialId: string;
}

export interface AppVariables {
  user?: AuthUser;
  device?: AuthDevice;
}

export interface AppEnv {
  Bindings: Env;
  Variables: AppVariables;
}
