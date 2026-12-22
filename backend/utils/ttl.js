// Lifetime of an upload. Shared by the download routes and the cleanup job:
// the cron only runs once a minute, so the routes enforce the limit too.
export const FILE_TTL_MS = 5 * 60 * 1000;

export const isExpired = (meta) => Date.now() - meta.createdAt >= FILE_TTL_MS;
