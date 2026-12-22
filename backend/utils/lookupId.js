// The name of an upload: made in the sender's browser from the secret code, which stays there.
export const isLookupId = (value) => typeof value === "string" && /^[0-9a-f]{32}$/.test(value);

// For logs: whoever has a lookup ID can fetch the ciphertext, and database errors quote it.
export const describeError = (error, lookupId) =>
  String(error?.stack ?? error).replaceAll(String(lookupId), "[lookup ID]");
