import FileMeta from "../models/FileMeta.js";
import { describeError } from "../utils/lookupId.js";
import { FILE_TTL_MS } from "../utils/ttl.js";

const deleteExpired = async () => {
  const cutoffTime = new Date(Date.now() - FILE_TTL_MS);
  const oldFiles = await FileMeta.find({ createdAt: { $lte: cutoffTime } });

  for (const file of oldFiles) {
    try {
      await file.deleteOne();
    } catch (error) {
      // The record is still there, so the next run retries.
      console.error(`Failed to delete stored file ${file.gridFsId}:`, describeError(error, file._id));
    }
  }
  if (oldFiles.length > 0) console.log(`Cleanup: ${oldFiles.length} expired files handled.`);
};

let running = null;

// Runs every minute. A run that takes longer is joined, not doubled.
const cleanupOldFiles = () => {
  running ??= deleteExpired().finally(() => {
    running = null;
  });
  return running;
};

export default cleanupOldFiles;
