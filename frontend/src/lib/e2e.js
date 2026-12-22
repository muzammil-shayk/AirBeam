// End-to-end encryption: the sender's browser locks, the receiver's browser opens. The server gets
// the lookup ID and the ciphertext, never the code, the secret, the name, the type or the content.
// Needs a secure page (https or localhost): browsers hide crypto.subtle elsewhere.
//
// Sender    code = generateCode(); secret = await deriveSecret(code)   (slow on purpose: start early)
//           item = packText(text) or await packEntries(entries, onProgress)   (pack.js)
//           blob = await encrypt(secret, item, onProgress)
//           POST /api/upload, multipart: lookupId = await lookupIdFor(secret), then blob
//             200 { file }   409 ID in use: start again with a new code   400, 500 { error }
//           show formatCode(code); link and QR = page address + buildFragment(secret)
// Receiver  secret = await deriveSecret(typed) if isValidCode(typed), or parseFragment(location.hash)
//           GET /api/download/info/<await lookupIdFor(secret)>
//             200 { files: [file] }   404 unknown or expired
//           GET /api/download/file/<file.gridFsId>, read as a Blob
//           await decrypt(secret, blob, onProgress)
//             { kind: "text" | "file" | "zip", name, type, size, blob, text (kind "text" only) }
//             or throws E2EError, code "damaged" or "unsupported"
// file = { lookupId, gridFsId, size (of the ciphertext), createdAt, originalName, contentType }; the
// last two are the same for every upload. onProgress gets a fraction from 0 to 1.
// Never put the code or the secret in a request, a log or a query string.

// Typed code: 12 characters of Crockford base32 (no I, L, O or U), 60 random bits.
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const CODE_LENGTH = 12;
// The receiver has only the code before the lookup, so this salt cannot be random per upload.
const CODE_SALT = "airbeam/v1/typed-code";
// OWASP Password Storage Cheat Sheet, PBKDF2-HMAC-SHA256.
const ITERATIONS = 600_000;
const SECRET_BYTES = 32;

const utf8 = (text) => new TextEncoder().encode(text);

export const generateCode = () =>
  // 256 is a multiple of 32, so the low five bits are unbiased.
  Array.from(crypto.getRandomValues(new Uint8Array(CODE_LENGTH)), (b) => ALPHABET[b & 31]).join("");

export const normalizeCode = (typed) =>
  typed
    .replace(/[\s\p{Pd}]/gu, "")
    .toUpperCase()
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1");

export const isValidCode = (typed) => {
  const code = normalizeCode(typed);
  return code.length === CODE_LENGTH && [...code].every((c) => ALPHABET.includes(c));
};

export const formatCode = (typed) => (normalizeCode(typed).match(/.{1,4}/gu) ?? []).join("-");

export const deriveSecret = async (typed) => {
  if (!isValidCode(typed)) throw new RangeError("Not a valid code");
  const key = await crypto.subtle.importKey("raw", utf8(normalizeCode(typed)), "PBKDF2", false, ["deriveBits"]);
  const params = { name: "PBKDF2", hash: "SHA-256", salt: utf8(CODE_SALT), iterations: ITERATIONS };
  return new Uint8Array(await crypto.subtle.deriveBits(params, key, SECRET_BYTES * 8));
};

const importSecret = (secret, usage) => {
  if (secret?.length !== SECRET_BYTES) throw new RangeError("The secret must be 32 bytes");
  return crypto.subtle.importKey("raw", secret, "HKDF", false, [usage]);
};

const hkdf = (salt, label) => ({ name: "HKDF", hash: "SHA-256", salt, info: utf8(label) });

export const lookupIdFor = async (secret) => {
  const key = await importSecret(secret, "deriveBits");
  const bits = await crypto.subtle.deriveBits(hkdf(new Uint8Array(), "airbeam/v1/lookup-id"), key, 128);
  return Array.from(new Uint8Array(bits), (b) => b.toString(16).padStart(2, "0")).join("");
};

export const buildFragment = (secret) =>
  `#${btoa(String.fromCharCode(...secret)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "")}`;

export const parseFragment = (hash) => {
  const text = hash.replace(/^#/, "");
  if (!/^[\w-]{43}$/.test(text)) return null;
  const secret = Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
  // Reject other spellings of the same bytes, so a mistyped last character is not accepted.
  return buildFragment(secret) === `#${text}` ? secret : null;
};

// Container, version 1:
//   header    "ABM" 0x01 + 16-byte random salt, authenticated with every part below
//   manifest  JSON { kind, name, type, size }, padded with spaces to 4096 bytes, + 16-byte tag
//   chunks    content (padded if small) in 1 MiB pieces, each + 16-byte tag; always at least one
// AES-256-GCM, key = HKDF(secret, salt). Nonce = 7 zero bytes, 4-byte part number (the manifest
// is 0), 1 byte that is 1 on the last chunk only, so moved, missing or added chunks do not open.
const MAGIC = [0x41, 0x42, 0x4d, 1];
const SALT_BYTES = 16;
const HEADER_BYTES = MAGIC.length + SALT_BYTES;
const MANIFEST_BYTES = 4096;
const TAG_BYTES = 16;
const CHUNK_BYTES = 1024 * 1024;
const CONTENT_START = HEADER_BYTES + MANIFEST_BYTES + TAG_BYTES;
const KINDS = ["text", "file", "zip"];

// Small items are padded up to a step, so their length gives away only the step: a message or
// link, a long note or source file, a document, a small photo. At worst this adds 768 KiB (0.6 s
// at 10 Mbit/s). From 1 MiB up nothing is added.
const PAD_STEPS = [4, 64, 256, 1024].map((kib) => kib * 1024);
const paddedSize = (size) => PAD_STEPS.find((step) => size <= step) ?? size;
const chunkCount = (size) => Math.ceil(paddedSize(size) / CHUNK_BYTES);

// code "unsupported": not an AirBeam container, or made by a newer version.
// code "damaged": wrong key, or the data was changed or cut short. The two cannot be told apart.
export class E2EError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "E2EError";
    this.code = code;
  }
}
const damaged = () => new E2EError("damaged", "Wrong key, or the data was changed or cut short");

const contentKey = async (secret, header, usage) =>
  crypto.subtle.deriveKey(
    hkdf(header.subarray(MAGIC.length), "airbeam/v1/content"),
    await importSecret(secret, "deriveKey"),
    { name: "AES-GCM", length: 256 },
    false,
    [usage],
  );

const partParams = (header, part, last) => {
  const iv = new Uint8Array(12);
  new DataView(iv.buffer).setUint32(7, part);
  iv[11] = last ? 1 : 0;
  return { name: "AES-GCM", iv, additionalData: header };
};

export const encrypt = async (secret, { kind, name, type, blob }, onProgress = () => {}) => {
  const manifest = new Uint8Array(MANIFEST_BYTES).fill(0x20);
  const json = utf8(JSON.stringify({ kind, name, type, size: blob.size }));
  if (json.length > MANIFEST_BYTES) throw new RangeError("The name or type is too long");
  manifest.set(json);

  const header = new Uint8Array(HEADER_BYTES);
  header.set(MAGIC);
  crypto.getRandomValues(header.subarray(MAGIC.length));
  const key = await contentKey(secret, header, "encrypt");

  const content = new Blob([blob, new Uint8Array(paddedSize(blob.size) - blob.size)]);
  const count = chunkCount(blob.size);
  const parts = [header, await crypto.subtle.encrypt(partParams(header, 0, false), key, manifest)];
  for (let i = 0; i < count; i++) {
    const chunk = await content.slice(i * CHUNK_BYTES, (i + 1) * CHUNK_BYTES).arrayBuffer();
    // One Blob per chunk lets the browser hold the result outside the page's own memory.
    parts.push(new Blob([await crypto.subtle.encrypt(partParams(header, i + 1, i === count - 1), key, chunk)]));
    onProgress((i + 1) / count);
  }
  return new Blob(parts, { type: "application/octet-stream" });
};

const readManifest = (bytes, containerSize) => {
  let manifest;
  try {
    manifest = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw damaged();
  }
  const { kind, name, type, size } = manifest ?? {};
  const valid =
    KINDS.includes(kind) &&
    typeof name === "string" &&
    typeof type === "string" &&
    Number.isSafeInteger(size) &&
    size >= 0 &&
    containerSize === CONTENT_START + paddedSize(size) + chunkCount(size) * TAG_BYTES;
  if (!valid) throw damaged();
  return { kind, name, type, size };
};

export const decrypt = async (secret, data, onProgress = () => {}) => {
  const sealed = data instanceof Blob ? data : new Blob([data]);
  const header = new Uint8Array(await sealed.slice(0, HEADER_BYTES).arrayBuffer());
  if (header.subarray(0, MAGIC.length).some((byte, i) => byte !== MAGIC[i])) {
    throw new E2EError("unsupported", "Not an AirBeam transfer, or made by a newer version");
  }
  const key = await contentKey(secret, header, "decrypt");
  const open = async (start, end, part, last) => {
    const bytes = await sealed.slice(start, end).arrayBuffer();
    return crypto.subtle.decrypt(partParams(header, part, last), key, bytes).catch(() => {
      throw damaged();
    });
  };

  const manifest = readManifest(await open(HEADER_BYTES, CONTENT_START, 0, false), sealed.size);
  const count = chunkCount(manifest.size);
  const parts = [];
  for (let i = 0; i < count; i++) {
    const start = CONTENT_START + i * (CHUNK_BYTES + TAG_BYTES);
    parts.push(new Blob([await open(start, start + CHUNK_BYTES + TAG_BYTES, i + 1, i === count - 1)]));
    onProgress((i + 1) / count);
  }
  // Always a neutral type: opened as a page, the sender's HTML would run with this site's rights.
  const blob = new Blob(parts).slice(0, manifest.size, "application/octet-stream");
  if (manifest.kind !== "text") return { ...manifest, blob };
  // ignoreBOM keeps the text exactly as it was typed.
  const text = new TextDecoder("utf-8", { ignoreBOM: true }).decode(await blob.arrayBuffer());
  return { ...manifest, blob, text };
};
