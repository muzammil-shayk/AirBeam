import { setTimeout as sleep } from "node:timers/promises";

const MAX_DELAY_MS = 30_000;

// Mongoose reconnects a connection that drops, but never retries a first connect that failed.
// Attempts run one after another and stop at the first success. Only the kind of error is logged:
// its message can quote the connection string.
export default async function connectWithRetry(connect, wait = sleep) {
  for (let delay = 1000; ; delay = Math.min(delay * 2, MAX_DELAY_MS)) {
    try {
      return await connect();
    } catch (err) {
      console.error(`MongoDB connection failed (${err.name}), retrying in ${delay / 1000} s`);
      await wait(delay);
    }
  }
}
