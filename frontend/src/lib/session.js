import { LIMITS } from "../content.js";

// What this tab sent and received, so a refresh keeps it. It holds the secret, so it goes when the
// key expires (value.createdAt plus the lifetime), whatever is on screen by then.
export const forget = (name) => {
  try {
    sessionStorage.removeItem(name);
  } catch {
    // Storage is blocked, so nothing was kept.
  }
};

const endOf = ({ createdAt }) => new Date(createdAt).getTime() + LIMITS.lifetimeMs;

export const recall = (name) => {
  try {
    const kept = JSON.parse(sessionStorage.getItem(name));
    const left = endOf(kept) - Date.now();
    if (left > 0) {
      setTimeout(() => recall(name), left + 1000);
      return kept;
    }
  } catch {
    // Nothing kept, or not readable.
  }
  forget(name);
  return null;
};

export const remember = (name, value) => {
  try {
    sessionStorage.setItem(name, JSON.stringify(value));
  } catch {
    return; // Storage is blocked: a refresh starts over.
  }
  recall(name); // sets the timer
};

// A refresh drops the timers, so set them again, whatever the page goes on to show.
["sent", "received"].forEach(recall);
