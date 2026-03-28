import "server-only";

import type { PoolClient, PoolConfig, QueryResult } from "pg";
import { Pool } from "pg";
import { serverEnv } from "@/lib/env/server";
import {
  applyPlacementRlsContext,
  type PlacementRlsContext,
} from "@/server/db/rls";

type PgPool = Pool;

declare global {
  var __placementDbPool: PgPool | undefined;
}

const toInt = (value: string | undefined, fallback: number) => {
  const parsed = Number.parseInt(value ?? "", 10);
  return Number.isFinite(parsed) ? parsed : fallback;
};

function resolveSsl() {
  try {
    const url = new URL(serverEnv.DATABASE_URL);
    const sslMode = url.searchParams.get("sslmode")?.toLowerCase();
    const isLocalHost = ["localhost", "127.0.0.1", "::1"].includes(
      url.hostname.toLowerCase(),
    );

    if (sslMode === "disable") {
      return false;
    }

    if (sslMode === "no-verify") {
      return { rejectUnauthorized: false };
    }

    return isLocalHost ? false : { rejectUnauthorized: false };
  } catch {
    return undefined;
  }
}

const basePoolConfig: PoolConfig = {
  connectionString: serverEnv.DATABASE_URL,
  max: toInt(process.env.PG_POOL_MAX, 12),
  idleTimeoutMillis: toInt(process.env.PG_POOL_IDLE_TIMEOUT, 10_000),
  connectionTimeoutMillis: toInt(
    process.env.PG_POOL_CONNECTION_TIMEOUT,
    10_000,
  ),
  maxUses: toInt(process.env.PG_POOL_MAX_USES, 7_500),
  keepAlive: true,
  ssl: resolveSsl(),
};

function createPool() {
  const pool = new Pool(basePoolConfig);
  pool.on("error", (error) => {
    console.error("Unexpected PostgreSQL pool error", error);
    resetPool();
  });
  return pool;
}

function getPool() {
  if (!globalThis.__placementDbPool) {
    globalThis.__placementDbPool = createPool();
  }

  return globalThis.__placementDbPool;
}

function resetPool() {
  const existing = globalThis.__placementDbPool;
  globalThis.__placementDbPool = undefined;
  if (existing) {
    existing.end().catch((error) => {
      console.error("Failed to close PostgreSQL pool", error);
    });
  }
}

function isConnectionError(error: unknown) {
  if (!error || typeof error !== "object") {
    return false;
  }

  const maybe = error as { code?: string; message?: string };
  const message = maybe.message?.toLowerCase() ?? "";
  return (
    ["57P01", "57P02", "57P03", "ECONNRESET"].includes(
      maybe.code?.toUpperCase() ?? "",
    ) ||
    message.includes("connection terminated unexpectedly") ||
    message.includes("server closed the connection unexpectedly")
  );
}

export type DBClient = PoolClient;

type TransactionOptions = {
  rlsContext?: PlacementRlsContext;
};

export async function query<T extends Record<string, unknown>>(
  text: string,
  params: unknown[] = [],
) {
  try {
    return await getPool().query<T>(text, params);
  } catch (error) {
    if (!isConnectionError(error)) {
      throw error;
    }

    resetPool();
    return getPool().query<T>(text, params);
  }
}

export async function withTransaction<T>(
  handler: (client: DBClient) => Promise<T>,
  options?: TransactionOptions,
) {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    await applyPlacementRlsContext(client, options?.rlsContext);
    const result = await handler(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    if (isConnectionError(error)) {
      resetPool();
    }
    throw error;
  } finally {
    client.release();
  }
}

export async function queryWithClient<T extends Record<string, unknown>>(
  client: DBClient,
  text: string,
  params: unknown[] = [],
): Promise<QueryResult<T>> {
  return client.query<T>(text, params);
}
