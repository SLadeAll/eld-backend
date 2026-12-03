import { rm } from "node:fs/promises";

const TEST_DB_DIR = "./data/test";

export async function setup() {
  await rm(TEST_DB_DIR, { recursive: true, force: true });
}

export async function teardown() {
  await rm(TEST_DB_DIR, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(() => undefined);
}
