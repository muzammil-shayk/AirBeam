import { deriveSecret, generateCode, lookupIdFor } from "./e2e.js";

// Browsers offer Web Crypto only on https and localhost.
export const canEncrypt = Boolean(globalThis.crypto?.subtle);

const makeKey = async () => {
  const code = generateCode();
  const secret = await deriveSecret(code);
  return { code, secret, lookupId: await lookupIdFor(secret) };
};

// Deriving takes up to a second on a phone, so the next upload's key is made before it is needed.
let next = null;
export const prepareKey = () => {
  next ??= makeKey();
  next.catch(() => {}); // whoever takes the key gets the error
};
export const takeKey = () => {
  const key = next ?? makeKey();
  next = null;
  return key;
};

// The same for a typed code: it starts with the last character, not with the button.
let typed = null;
export const secretFor = (code) => {
  if (typed?.code !== code) typed = { code, secret: deriveSecret(code) };
  return typed.secret;
};
