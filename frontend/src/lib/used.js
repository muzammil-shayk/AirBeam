// Set by the first thing sent or received on this device; the home-screen hint waits for it.
const KEY = "airbeam.used";

export const hasTransferred = () => {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
};

export const noteTransfer = () => {
  try {
    localStorage.setItem(KEY, "1");
  } catch {
    // Private mode: nothing is remembered.
  }
};
