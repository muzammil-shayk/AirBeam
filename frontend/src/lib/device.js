// Phones and tablets without a mouse: other wording, and Enter makes a new line in the text box.
export const touchOnly = () =>
  window.matchMedia("(hover: none) and (pointer: coarse)").matches;
