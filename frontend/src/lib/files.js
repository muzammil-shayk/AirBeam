import { LIMITS } from "../content.js";

// The name a received text gets when it is saved.
export const TEXT_FILE = "AirBeam-text.txt";

// Files nobody means to share. Dropped silently when they ride along in a folder.
const JUNK = new Set([".DS_Store", "Thumbs.db", "desktop.ini"]);

const baseName = (path) => path.slice(path.lastIndexOf("/") + 1);

export const isJunk = (entry) => JUNK.has(baseName(entry.path));
export const entryKey = (e) => `${e.path}|${e.file.size}|${e.file.lastModified}`;
export const toEntry = (file) => ({
  file,
  path: file.webkitRelativePath || file.name,
});
export const totalBytes = (entries) =>
  entries.reduce((sum, e) => sum + e.file.size, 0);

export const formatBytes = (bytes) => {
  const [n, unit] =
    bytes < 1024
      ? [bytes, "B"]
      : bytes < 1024 * 1024
        ? [bytes / 1024, "KB"]
        : [bytes / 1024 / 1024, "MB"];
  return `${n.toFixed(1).replace(/\.0$/, "")}\u00a0${unit}`;
};

// Invisible direction marks can make "gpj.exe" read as "exe.jpg". Received names go without them.
export const plainName = (name) =>
  name.replace(/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "");

export const extension = (name) => name.match(/\.([a-z0-9]{1,4})$/i)?.[1] ?? "";

// UTF-8 is at most 3 bytes per UTF-16 unit, so most text never needs encoding to be measured.
export const textTooBig = (text) =>
  text.length * 3 > LIMITS.maxBytes && new Blob([text]).size > LIMITS.maxBytes;

// The list as shown: loose files one row each, a folder as one row.
export const toRows = (entries) => {
  const rows = [];
  const folders = new Map();
  entries.forEach((entry) => {
    const slash = entry.path.indexOf("/");
    if (slash === -1) {
      rows.push({ kind: "file", key: entryKey(entry), entry });
      return;
    }
    const name = entry.path.slice(0, slash);
    let group = folders.get(name);
    if (!group) {
      group = { kind: "folder", key: `${name}/`, name, count: 0, size: 0 };
      folders.set(name, group);
      rows.push(group);
    }
    group.count += 1;
    group.size += entry.file.size;
  });
  return rows;
};

// readEntries returns the directory in batches (about 100): call it until it comes back empty.
const readAll = (reader) =>
  new Promise((resolve, reject) => {
    const all = [];
    const next = () =>
      reader.readEntries((batch) => {
        if (batch.length === 0) resolve(all);
        else {
          all.push(...batch);
          next();
        }
      }, reject);
    next();
  });

// Flatten a dropped file or directory entry into { file, path } pairs. Empty folders add nothing.
export const walk = async (entry, out) => {
  if (out.length > LIMITS.maxFiles) return; // already over the cap, stop reading
  if (entry.isFile) {
    const file = await new Promise((res, rej) => entry.file(res, rej));
    out.push({ file, path: entry.fullPath.replace(/^\//, "") });
  } else if (entry.isDirectory) {
    for (const child of await readAll(entry.createReader())) {
      await walk(child, out);
    }
  }
};

// Folder picking on phones: Chrome 132, Firefox 142 and iOS 18.4 were the first where it works.
// Older ones expose webkitdirectory but ignore it, so the property alone proves nothing there
// (MDN browser-compat-data, HTMLInputElement.webkitdirectory).
export const canPickFolders = ({ userAgent, maxTouchPoints }, hasProperty) => {
  if (!hasProperty) return false;
  const version = (re) => parseFloat(userAgent.match(re)?.[1] ?? "0");
  if (/android/i.test(userAgent)) {
    return version(/Firefox\/(\d+)/) >= 142 || version(/Chrome\/(\d+)/) >= 132;
  }
  if (/iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1)) {
    const os = userAgent.match(/OS (\d+)_(\d+)/);
    const [major, minor] = os
      ? [Number(os[1]), Number(os[2])]
      : (userAgent.match(/Version\/(\d+)\.(\d+)/) ?? []).slice(1).map(Number);
    return major > 18 || (major === 18 && minor >= 4);
  }
  return true;
};
