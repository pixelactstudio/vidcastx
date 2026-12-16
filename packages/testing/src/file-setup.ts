/**
 * Vitest setup file for integration tests: runs before each test file, after
 * the global setup (`startTestServices`) and before the file imports anything
 * that reads its environment. Gives the file its own database, Redis database
 * and bucket, and points the standard variables at them.
 */
import { createTestBucket, S3_ENDPOINT_VARIABLE, testObjectStorageServer } from "./object-storage";
import { cloneTemplateDatabase, TEMPLATE_DATABASE_URL_VARIABLE } from "./postgres";
import { claimRedisDatabase, REDIS_HOST_VARIABLE, REDIS_PORT_VARIABLE } from "./redis";
import { RUN_ID_VARIABLE } from "./services";

async function assignDatabase(): Promise<void> {
  const templateUrl = process.env[TEMPLATE_DATABASE_URL_VARIABLE];
  if (!templateUrl) return;
  process.env.DATABASE_URL = await cloneTemplateDatabase(templateUrl, process.env[RUN_ID_VARIABLE] ?? "run");
}

async function assignRedis(): Promise<void> {
  const host = process.env[REDIS_HOST_VARIABLE];
  const port = process.env[REDIS_PORT_VARIABLE];
  if (!host || !port) return;
  const database = await claimRedisDatabase(host, Number(port));
  process.env.REDIS_HOST = host;
  process.env.REDIS_PORT = port;
  process.env.REDIS_DB = String(database);
  process.env.REDIS_PASSWORD = "";
}

async function assignBucket(): Promise<void> {
  if (!process.env[S3_ENDPOINT_VARIABLE]) return;
  const server = testObjectStorageServer();
  process.env.S3_ENDPOINT = server.endpoint;
  process.env.S3_PUBLIC_ENDPOINT = "";
  process.env.S3_REGION = server.region;
  process.env.S3_ACCESS_KEY_ID = server.accessKeyId;
  process.env.S3_SECRET_ACCESS_KEY = server.secretAccessKey;
  process.env.S3_FORCE_PATH_STYLE = "true";
  process.env.S3_BUCKET_NAME = await createTestBucket(server);
}

await Promise.all([assignDatabase(), assignRedis(), assignBucket()]);
