// Send and Receive in the browser's history, so that Back goes from Receive to Send. Send is the
// ground floor: Receive is one entry on top of it, and Back from Send leaves the site. An entry holds
// the name of the page and nothing else, never a key or a link.

// over: the entry below this one is Send.
export const stamp = (history, page, over = false) => history.replaceState({ page, over }, "");

let goingBack = false; // back() answers later, and a second tap must not go back twice

// A tap on a tab. True if the page should change now; false if it stays, or changes with popstate.
export const visit = (history, page) => {
  if (goingBack || history.state?.page === page) return false;
  if (page === "download") history.pushState({ page, over: true }, "");
  else if (history.state?.over) {
    goingBack = true;
    history.back();
    return false;
  } else stamp(history, page); // opened on Receive: nothing below to go back to
  return true;
};

// After popstate: the page to show, or null for an entry that is not ours (a pasted link).
export const landed = (history) => {
  goingBack = false;
  return history.state?.page ?? null;
};
