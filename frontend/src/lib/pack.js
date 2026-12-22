// Turns what the sender picked into the one item that e2e.js encrypts: { kind, name, type, blob }.
//   packText(text)                      kind "text"
//   packEntries(entries, onProgress?)   entries: [{ file, path }], as made by files.js.
//     One loose file: kind "file", returned as it is, without reading it.
//     Several files, or anything from a folder: kind "zip", named AirBeam.zip.
//     onProgress(fraction 0..1) is called at most 100 times. Rejects if a file cannot be read.

import { TEXT_FILE } from "./files.js";

// Browsers give folder files a relative path ("photos/a.jpg"). Clean it so the zip cannot hold
// absolute or ".." entries.
export const safeEntryPath = (path) =>
  path
    .replace(/\\/g, "/")
    .split("/")
    // eslint-disable-next-line no-control-regex
    .map((part) => part.replace(/[\u0000-\u001f]/g, "").trim())
    .filter((part) => part && part !== "." && part !== "..")
    .join("/") || "file";

// Two files can share a path (two "a.jpg" picked from different folders). Later ones become
// "a (2).jpg": JSZip would otherwise keep only the last one.
export const uniqueEntryPaths = (paths) => {
  const used = new Set();
  return paths.map((raw) => {
    const path = safeEntryPath(raw);
    const dot = path.lastIndexOf(".");
    const cut = dot > path.lastIndexOf("/") + 1 ? dot : path.length;
    let unique = path;
    for (let n = 2; used.has(unique); n++) unique = `${path.slice(0, cut)} (${n})${path.slice(cut)}`;
    used.add(unique);
    return unique;
  });
};

export const packText = (text) => ({
  kind: "text",
  name: TEXT_FILE,
  type: "text/plain",
  blob: new Blob([text]),
});

const SAMPLE_BYTES = 16 * 1024;
const FLUSH_BYTES = 4 * 1024 * 1024;
const READ_AHEAD = 4;

// Photos, videos and archives are already packed: compressing them again costs seconds and saves
// nothing. Bytes from the middle of the file tell, because packed data uses all 256 values evenly
// (close to 8 bits of entropy per byte; text is near 5).
const compresses = async (file) => {
  const start = Math.max(0, Math.floor((file.size - SAMPLE_BYTES) / 2));
  const sample = new Uint8Array(await file.slice(start, start + SAMPLE_BYTES).arrayBuffer());
  const counts = new Array(256).fill(0);
  for (const byte of sample) counts[byte] += 1;
  const bits = counts.reduce((sum, n) => (n ? sum - (n / sample.length) * Math.log2(n / sample.length) : sum), 0);
  return bits < 7.5;
};

const zipEntries = async (entries, onProgress) => {
  const { default: JSZip } = await import("jszip");
  const paths = uniqueEntryPaths(entries.map((e) => e.path));
  const deflate = await Promise.all(entries.map((e) => compresses(e.file)));

  // JSZip would read every file at once. Hand it promises instead, settle each shortly before its
  // turn, and drop each file once it is written.
  const zip = new JSZip();
  const readers = entries.map(({ file }, i) => {
    let read;
    const bytes = new Promise((resolve) => {
      read = () => resolve(file.arrayBuffer());
    });
    zip.file(paths[i], bytes, {
      compression: deflate[i] ? "DEFLATE" : "STORE",
      compressionOptions: { level: 1 }, // favour speed
      createFolders: false,
    });
    return read;
  });
  const readNext = () => readers.shift()?.();
  for (let i = 0; i < READ_AHEAD; i++) readNext();

  const parts = [];
  let pending = [];
  let pendingBytes = 0;
  const flush = () => {
    parts.push(new Blob(pending));
    pending = [];
    pendingBytes = 0;
  };
  let current = null;
  let percent = 0;
  await new Promise((resolve, reject) => {
    zip
      .generateInternalStream({ type: "uint8array" })
      .on("data", (chunk, meta) => {
        if (meta.currentFile && meta.currentFile !== current) {
          current = meta.currentFile;
          zip.remove(current);
          readNext();
        }
        pending.push(chunk);
        pendingBytes += chunk.length;
        if (pendingBytes >= FLUSH_BYTES) flush();
        if (Math.floor(meta.percent) > percent) {
          percent = Math.floor(meta.percent);
          onProgress(percent / 100);
        }
      })
      .on("error", reject)
      .on("end", resolve)
      .resume();
  });
  flush();
  return new Blob(parts);
};

export const packEntries = async (entries, onProgress = () => {}) => {
  const [{ file, path }] = entries;
  if (entries.length === 1 && !/[\\/]/.test(path)) {
    return { kind: "file", name: path, type: file.type, blob: file };
  }
  return { kind: "zip", name: "AirBeam.zip", type: "application/zip", blob: await zipEntries(entries, onProgress) };
};
