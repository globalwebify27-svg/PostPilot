export const CLEANUP_DELAY_HOURS = Number(process.env.CLEANUP_DELAY_HOURS ?? 72);
export const CLEANUP_DELAY_MS = CLEANUP_DELAY_HOURS * 60 * 60 * 1000;

export const WORKER_CONCURRENCY = Number(process.env.WORKER_CONCURRENCY ?? 3);
export const WORKER_ID = process.env.WORKER_ID ?? `postpilot-worker-${process.pid}`;
export const MAX_PUBLISH_ATTEMPTS = Number(process.env.MAX_PUBLISH_ATTEMPTS ?? 5);
export const MAX_CLEANUP_ATTEMPTS = Number(process.env.MAX_CLEANUP_ATTEMPTS ?? 5);

export function getRequiredEnv(name: string): string {
  const val = process.env[name];
  if (!val) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return val;
}
