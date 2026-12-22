import { parseFragment } from "./e2e.js";

// Reads the link this page was opened with and removes it from the address at once, so the secret
// does not stay on screen. The browser may already have put it in its history: Firefox does.
// Returns { secret }, { problem } or null.
export const takeLink = ({ location, history } = window) => {
  const { pathname, search, hash } = location;
  const secret = parseFragment(hash);
  const old = new URLSearchParams(search).has("key");
  // "#main" is the skip link.
  if (!secret && !old && ["", "#", "#main"].includes(hash)) return null;
  // "//x" would mean another website, which replaceState refuses.
  history.replaceState(null, "", pathname.replace(/^\/+/, "/"));
  if (secret) return { secret };
  return { problem: old ? "oldLink" : "brokenLink" };
};
