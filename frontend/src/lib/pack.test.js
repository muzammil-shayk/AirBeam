// Run: node --test src/lib/
import test from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { execFileSync } from "node:child_process";
import nodeCrypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import { packEntries, packText, safeEntryPath, uniqueEntryPaths } from "./pack.js";

const entry = (path, bytes, type = "") => ({ path, file: new File([bytes], path.split("/").at(-1), { type }) });

// Python's zipfile checks every CRC while reading: a second opinion on the archive.
const LIST = `
import zipfile,json,sys,hashlib
z=zipfile.ZipFile(sys.argv[1])
print(json.dumps([[i.filename,hashlib.sha256(z.read(i)).hexdigest(),i.compress_size,i.file_size] for i in z.infolist()]))`;
const unzip = async (blob) => {
  const dir = fs.mkdtempSync(`${os.tmpdir()}/pack-`);
  try {
    fs.writeFileSync(`${dir}/o.zip`, Buffer.from(await blob.arrayBuffer()));
    const rows = JSON.parse(execFileSync("python3", ["-I", "-c", LIST, `${dir}/o.zip`], { maxBuffer: 1e8 }));
    return new Map(rows.map(([name, sha, packed, size]) => [name, { sha, packed, size }]));
  } finally {
    fs.rmSync(dir, { recursive: true });
  }
};
const sha = (bytes) => nodeCrypto.createHash("sha256").update(bytes).digest("hex");

test("entry paths are safe and never overwrite each other", () => {
  assert.equal(safeEntryPath("../../etc/passwd"), "etc/passwd");
  assert.equal(safeEntryPath("/abs\\win\\a.txt"), "abs/win/a.txt");
  assert.equal(safeEntryPath("a\u0000/ ./b\n.txt"), "a/b.txt");
  assert.equal(safeEntryPath("../.."), "file");
  assert.deepEqual(uniqueEntryPaths(["a.jpg", "a.jpg", "d/b", "d/b", "d.x/b", "d.x/b"]),
    ["a.jpg", "a (2).jpg", "d/b", "d/b (2)", "d.x/b", "d.x/b (2)"]);
  assert.deepEqual(uniqueEntryPaths(["a.jpg", "a (2).jpg", "a.jpg", "a.jpg"]),
    ["a.jpg", "a (2).jpg", "a (3).jpg", "a (4).jpg"]);
  assert.deepEqual(uniqueEntryPaths(["a.jpg", "a.jpg", "a (2).jpg"]), ["a.jpg", "a (2).jpg", "a (2) (2).jpg"]);
});

test("text is packed as text", async () => {
  const { blob, ...rest } = packText("سلام\r\n");
  assert.deepEqual(rest, { kind: "text", name: "AirBeam-text.txt", type: "text/plain" });
  assert.deepEqual(Buffer.from(await blob.arrayBuffer()), Buffer.from("سلام\r\n"));
});

test("one loose file stays that file", async () => {
  const one = entry("résumé ✓.pdf", "body", "application/pdf");
  assert.deepEqual(await packEntries([one]), {
    kind: "file", name: "résumé ✓.pdf", type: "application/pdf", blob: one.file,
  });
});

test("a folder, even with one file in it, becomes a zip", async () => {
  const { blob, ...rest } = await packEntries([entry("photos/a.jpg", "x")]);
  assert.deepEqual(rest, { kind: "zip", name: "AirBeam.zip", type: "application/zip" });
  assert.deepEqual([...(await unzip(blob)).keys()], ["photos/a.jpg"]);
});

test("many files keep their paths and every byte", async () => {
  const big = nodeCrypto.randomBytes(300_000);
  const files = {
    "photos/a.jpg": "one", "photos/sub/b.bin": big, "photos/empty.txt": "", "résumé ✓.pdf": "five", "سلام/نامه.txt": "six",
  };
  const entries = Object.entries(files).map(([path, bytes]) => entry(path, bytes));
  entries.push(entry("../evil.txt", "three"), entry("photos/a.jpg", "four"));
  const got = await unzip((await packEntries(entries)).blob);
  const want = { ...files, "evil.txt": "three", "photos/a (2).jpg": "four" };
  assert.deepEqual([...got.keys()].sort(), Object.keys(want).sort());
  for (const [path, bytes] of Object.entries(want)) assert.equal(got.get(path).sha, sha(bytes), path);
});

test("what compresses is compressed, what does not is stored", async () => {
  const got = await unzip((await packEntries([
    entry("log.txt", "a line of a log file\n".repeat(20_000)),
    entry("photo.jpg", nodeCrypto.randomBytes(400_000)),
    // A plain header in front of packed data, like a photo with a caption block.
    entry("mixed.raw", Buffer.concat([Buffer.alloc(40_000), nodeCrypto.randomBytes(400_000)])),
  ])).blob);
  assert.ok(got.get("log.txt").packed < 420_000 / 10);
  assert.equal(got.get("photo.jpg").packed, 400_000);
  assert.equal(got.get("mixed.raw").packed, 440_000);
});

test("files are read a few at a time and progress climbs to 1", async () => {
  let reads = 0;
  const entries = Array.from({ length: 40 }, (_, i) => {
    const e = entry(`d/${i}`, nodeCrypto.randomBytes(100_000));
    e.file.arrayBuffer = () => {
      reads += 1;
      return Blob.prototype.arrayBuffer.call(e.file);
    };
    return e;
  });
  const steps = [];
  await packEntries(entries, (p) => steps.push([p, reads]));
  assert.ok(steps[0][1] <= 8, `${steps[0][1]} files in memory at the start`);
  assert.equal(reads, 40);
  assert.equal(steps.at(-1)[0], 1);
  assert.ok(steps.length > 20 && steps.every(([p], i) => p <= 1 && (i === 0 || p >= steps[i - 1][0])));
});

test("a file that cannot be read fails the whole pack", async () => {
  const bad = entry("d/bad", "x".repeat(10));
  bad.file.arrayBuffer = async () => {
    throw new DOMException("gone", "NotReadableError");
  };
  await assert.rejects(packEntries([entry("d/a", "1"), bad, entry("d/c", "3")]), { name: "NotReadableError" });
});
