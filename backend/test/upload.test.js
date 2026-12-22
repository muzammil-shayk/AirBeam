// Real routers and real Mongoose documents over an in-memory stand-in for the MongoDB driver, so
// what the tests see in `rows` is what would be stored. No connection is opened, no .env is loaded.
import test, { after, before, beforeEach, mock } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { Readable, Writable } from "node:stream";
import express from "express";
import mongoose from "mongoose";
import { GridFSBucket } from "mongodb";
import FileMeta from "../models/FileMeta.js";
import uploadRoutes from "../routes/upload.js";
import downloadRoutes from "../routes/download.js";
import cleanupOldFiles from "../services/cleanup.js";
import * as e2e from "../../frontend/src/lib/e2e.js";
import { packEntries, packText } from "../../frontend/src/lib/pack.js";

const ID = "0123456789abcdef0123456789abcdef";
const MINUTE = 60 * 1000;

const rows = new Map(); // String(_id) -> stored record
const blobs = new Map(); // String(GridFS id) -> { filename, options, bytes }, bytes null once the chunks are gone
const logs = [];
let failing = {}; // operation name -> error to throw
let onStore = () => {};
let onWrite = () => {};
let server, base;

const maybeFail = (name) => {
  const error = failing[name];
  if (error) throw error;
};
const matches = (row, filter) =>
  Object.entries(filter).every(([field, want]) =>
    want?.$lte ? row[field] <= want.$lte : String(row[field]) === String(want)
  );
const select = (filter) => [...rows.values()].filter((row) => matches(row, filter));

before(() => {
  mock.method(FileMeta.collection, "insertOne", async (doc) => {
    maybeFail("insertOne");
    if (rows.has(String(doc._id))) {
      throw Object.assign(new Error(`E11000 duplicate key error dup key: { _id: "${doc._id}" }`), { code: 11000 });
    }
    rows.set(String(doc._id), { ...doc });
    return { acknowledged: true, insertedId: doc._id };
  });
  mock.method(FileMeta.collection, "find", (filter) => ({ toArray: async () => (maybeFail("find"), select(filter)) }));
  mock.method(FileMeta.collection, "findOne", async (filter) => select(filter)[0] ?? null);
  mock.method(FileMeta.collection, "updateOne", async (filter, { $set, $unset = {} }) => {
    maybeFail("updateOne");
    const [row] = select(filter);
    if (row) Object.assign(row, $set);
    for (const field of Object.keys($unset)) if (row) delete row[field];
    return { matchedCount: row ? 1 : 0, modifiedCount: row ? 1 : 0 };
  });
  mock.method(FileMeta.collection, "deleteOne", async (filter) => {
    const [row] = select(filter);
    if (row) rows.delete(String(row._id));
    return { deletedCount: row ? 1 : 0 };
  });
  mongoose.connection.db = {
    collection: (name) => ({
      deleteMany: async ({ files_id }) => {
        assert.equal(name, "uploads.chunks");
        maybeFail("deleteChunks");
        if (blobs.has(String(files_id))) blobs.get(String(files_id)).bytes = null;
      },
      deleteOne: async ({ _id }) => {
        assert.equal(name, "uploads.files");
        maybeFail("deleteFile");
        blobs.delete(String(_id));
      },
    }),
  };
  mock.method(GridFSBucket.prototype, "openUploadStreamWithId", (id, filename, options) => {
    const chunks = [];
    return new Writable({
      write: (chunk, encoding, done) => {
        chunks.push(chunk);
        done(onWrite(chunk));
      },
      final: async (done) => {
        await onStore();
        blobs.set(String(id), { filename, options, bytes: Buffer.concat(chunks) });
        done(failing.store);
      },
    });
  });
  mock.method(GridFSBucket.prototype, "openDownloadStream", (id) => Readable.from([blobs.get(String(id)).bytes]));
  for (const level of ["log", "error", "warn", "info"]) {
    mock.method(console, level, (...args) => logs.push(args.map((a) => a?.stack ?? String(a)).join(" ")));
  }

  const app = express();
  app.use("/api/upload", uploadRoutes);
  app.use("/api/download", downloadRoutes);
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}/api`;
});
after(() => {
  server.close();
  server.closeAllConnections();
});
beforeEach(() => {
  rows.clear();
  blobs.clear();
  logs.length = 0;
  failing = {};
  onStore = () => {};
  onWrite = () => {};
});

const send = (parts) => {
  const form = new FormData();
  for (const [name, value, filename] of parts) form.append(name, value, ...(filename ? [filename] : []));
  return fetch(`${base}/upload`, { method: "POST", body: form });
};
const bytes = Buffer.from("opaque ciphertext");
const upload = (id = ID, body = bytes) => send([["lookupId", id], ["blob", new Blob([body])]]);
const info = (id = ID) => fetch(`${base}/download/info/${id}`);
const SENT_FIELDS = ["contentType", "createdAt", "gridFsId", "lookupId", "originalName", "size"];

test("an upload is stored under the client's ID and comes back byte for byte", async () => {
  const start = Date.now();
  const r = await upload();
  assert.equal(r.status, 200);
  const { file } = await r.json();
  assert.deepEqual(Object.keys(file).sort(), SENT_FIELDS);
  assert.equal(file.lookupId, ID);
  assert.equal(file.size, 17);
  assert.equal(file.originalName, "airbeam.bin");
  assert.equal(file.contentType, "application/octet-stream");
  assert.ok(new Date(file.createdAt) >= start && new Date(file.createdAt) <= Date.now());

  const listed = await (await info()).json();
  assert.deepEqual(listed, { files: [file] });
  const down = await fetch(`${base}/download/file/${file.gridFsId}`);
  assert.equal(down.status, 200);
  assert.equal(down.headers.get("content-type"), "application/octet-stream");
  assert.match(down.headers.get("content-disposition"), /^attachment; filename="airbeam\.bin"/);
  assert.deepEqual(Buffer.from(await down.arrayBuffer()), bytes);
});

test("nothing about the sender or the file is stored: no IP, name or type", async () => {
  const blob = new Blob([bytes], { type: "text/x-secret" });
  const r = await send([["lookupId", ID], ["blob", blob, "secret-name.txt"]]);
  assert.equal(r.status, 200);
  const [row] = rows.values();
  assert.deepEqual(Object.keys(row).sort(), ["_id", "contentType", "createdAt", "gridFsId", "originalName", "size"]);
  const [stored] = blobs.values();
  assert.equal(stored.filename, "airbeam.bin");
  const everything = JSON.stringify([row, stored.filename, stored.options ?? null, await r.json(), logs]);
  assert.doesNotMatch(everything, /secret|127\.0\.0\.1|::1|::ffff/);
});

test("a record made before the change still never returns its IP", async () => {
  rows.set(ID, {
    _id: ID, filename: "a", originalName: "a", size: 1, contentType: "text/plain", downloadKey: "KEY12345",
    gridFsId: new mongoose.Types.ObjectId(), uploaderIP: "203.0.113.9", createdAt: new Date(),
  });
  const text = await (await info()).text();
  assert.match(text, /"files":\[\{/);
  assert.doesNotMatch(text, /203\.0\.113\.9|uploaderIP|KEY12345/);
});

test("anything but one blob and one well-formed ID is refused and stores nothing", async () => {
  const blob = new Blob([bytes]);
  const good = ["lookupId", ID];
  const cases = {
    "no ID": [["blob", blob]],
    "ID too short": [["lookupId", ID.slice(1)], ["blob", blob]],
    "ID too long": [["lookupId", `${ID}0`], ["blob", blob]],
    "ID in upper case": [["lookupId", ID.toUpperCase()], ["blob", blob]],
    "ID with a line end": [["lookupId", `${ID}\n`], ["blob", blob]],
    "ID as a query object": [["lookupId[$ne]", "x"], ["blob", blob]],
    "ID as a list": [["lookupId[]", ID], ["blob", blob]],
    "two IDs": [good, good, ["blob", blob]],
    "an extra field": [good, ["name", "holiday.jpg"], ["blob", blob]],
    "no blob": [good],
    "an empty blob": [good, ["blob", new Blob([])]],
    "two blobs": [good, ["blob", blob], ["blob", blob]],
    "the old upload form": [["files", blob, "a.txt"]],
    "a second file under another name": [good, ["blob", blob], ["files", blob]],
  };
  for (const [name, parts] of Object.entries(cases)) {
    const r = await send(parts);
    assert.equal(r.status, 400, name);
    assert.equal(typeof (await r.json()).error, "string", name);
  }
  const broken = { method: "POST", headers: { "Content-Type": "multipart/form-data; boundary=x" }, body: "--x\r\nnonsense" };
  assert.equal((await fetch(`${base}/upload`, broken)).status, 400, "broken form");
  assert.equal((await fetch(`${base}/upload`, { method: "POST" })).status, 400, "no body");
  assert.equal(rows.size, 0);
  assert.equal(blobs.size, 0);
});

test("200 MiB of content plus container overhead fits, much more does not", async () => {
  // 200 MiB in 200 chunks of 16-byte tags plus header and manifest.
  const r = await upload(ID, Buffer.alloc(200 * 1048576 + 200 * 16 + 4132));
  assert.equal(r.status, 200);
  const over = await upload(ID.replace("0", "1"), Buffer.alloc(205 * 1048576));
  assert.equal(over.status, 400);
});

test("an ID in use is a conflict, and the first upload is untouched", async () => {
  const { file } = await (await upload()).json();
  const second = await upload(ID, Buffer.from("other"));
  assert.equal(second.status, 409);
  assert.equal(typeof (await second.json()).error, "string");
  assert.deepEqual(await (await info()).json(), { files: [file] });
  assert.equal(blobs.size, 1);
});

test("of many uploads racing for one ID exactly one wins", async () => {
  const all = await Promise.all(Array.from({ length: 8 }, (_, i) => upload(ID, Buffer.from(`try ${i}`))));
  assert.deepEqual(all.map((r) => r.status).sort(), [200, 409, 409, 409, 409, 409, 409, 409]);
  assert.equal(rows.size, 1);
  assert.equal(blobs.size, 1);
});

test("an upload is invisible until it is completely stored, and its five minutes start then", async () => {
  let during, stored;
  onStore = async () => {
    const [row] = rows.values();
    during = await Promise.all([info(), fetch(`${base}/download/file/${row.gridFsId}`)]);
    await new Promise((resolve) => setTimeout(resolve, 20));
    stored = Date.now();
  };
  const { file } = await (await upload()).json();
  assert.deepEqual(during.map((r) => r.status), [404, 404]);
  assert.ok(new Date(file.createdAt) >= stored);
  assert.equal((await info()).status, 200);
});

test("when storing fails nothing is left behind and the ID is free again", async () => {
  failing = { store: new Error("disk full") };
  assert.equal((await upload()).status, 500);
  assert.equal(rows.size + blobs.size, 0);
  failing = {};
  assert.equal((await upload()).status, 200);
});

test("when storing and tidying up both fail, cleanup still finds the bytes later", async () => {
  failing = { updateOne: new Error("network"), deleteChunks: new Error("network") };
  assert.equal((await upload()).status, 500);
  assert.equal((await info()).status, 404);
  assert.equal(blobs.size, 1);
  failing = {};
  for (const row of rows.values()) row.createdAt = new Date(Date.now() - 6 * MINUTE);
  await cleanupOldFiles();
  assert.equal(rows.size + blobs.size, 0);
});

test("the lookup ID never reaches the logs, even inside database errors", async () => {
  await upload();
  await upload();
  failing = { find: new Error(`query { _id: '${ID}' } failed`) };
  assert.equal((await info()).status, 500);
  failing = { insertOne: new Error(`insert of ${ID} failed`) };
  assert.equal((await upload()).status, 500);
  failing = { deleteChunks: new Error(`delete for ${ID} failed`) };
  for (const row of rows.values()) row.createdAt = new Date(0);
  await cleanupOldFiles();
  assert.ok(logs.filter((line) => line.includes("failed")).length >= 3, "the errors are logged");
  assert.doesNotMatch(logs.join("\n"), new RegExp(ID));
});

test("a big upload goes to storage in small pieces, so memory never holds it twice", async () => {
  const body = randomBytes(5 * 1048576 + 1);
  const sizes = [];
  onWrite = (chunk) => void sizes.push(chunk.length);
  const { file } = await (await upload(ID, body)).json();
  assert.equal(file.size, 5242881);
  assert.ok(Math.max(...sizes) <= 256 * 1024, `largest piece: ${Math.max(...sizes)}`);
  const [stored] = blobs.values();
  assert.ok(stored.bytes.equals(body));
});

test("a big upload is stored in few large pieces, a small one takes no more room than it needs", async () => {
  const big = 5 * 1048576;
  for (const [size, piece] of [[1, 1], [1024, 1024], [big - 1, big - 1], [big, big], [big + 1, big]]) {
    blobs.clear();
    rows.clear();
    assert.equal((await upload(ID, Buffer.alloc(size))).status, 200);
    const [stored] = blobs.values();
    assert.equal(stored.options?.chunkSizeBytes, piece, `an upload of ${size} bytes`);
  }
});

test("storage that fails halfway leaves nothing behind and the ID free", async () => {
  let written = 0;
  onWrite = (chunk) => ((written += chunk.length) > 1048576 ? new Error("disk full") : undefined);
  assert.equal((await upload(ID, randomBytes(3 * 1048576))).status, 500);
  assert.equal(rows.size + blobs.size, 0);
  onWrite = () => {};
  assert.equal((await upload()).status, 200);
});

test("a malformed file ID gives the same 404 as an unknown one, and no error in the log", async () => {
  const unknown = String(new mongoose.Types.ObjectId());
  for (const id of [unknown, "x", "123456789012", "z".repeat(24), `${unknown}0`, "%00"]) {
    const r = await fetch(`${base}/download/file/${id}`);
    assert.equal(r.status, 404, id);
    assert.deepEqual(await r.json(), { message: "File not found." });
  }
  assert.deepEqual(logs, []);
});

test("an unknown or malformed ID gives the same 404", async () => {
  for (const id of [ID, "KEY12345", ID.toUpperCase(), `${ID}%0A`]) {
    const r = await info(id);
    assert.equal(r.status, 404, id);
    assert.deepEqual(await r.json(), { message: "Files not found or key is invalid." });
  }
});

test("a download cut off by expiry fails at once instead of hanging", { timeout: 5000 }, async () => {
  const { file } = await (await upload()).json();
  GridFSBucket.prototype.openDownloadStream.mock.mockImplementationOnce(() =>
    Readable.from(
      (async function* () {
        yield bytes;
        await new Promise((resolve) => setTimeout(resolve, 50));
        throw new Error("ChunkIsMissing");
      })()
    )
  );
  const r = await fetch(`${base}/download/file/${file.gridFsId}`);
  assert.equal(r.status, 200);
  await assert.rejects(r.arrayBuffer());
});

test("cleanup removes the record, the file entry and the chunks of expired uploads only", async () => {
  await upload();
  const young = "f".repeat(32);
  await upload(young);
  rows.get(ID).createdAt = new Date(Date.now() - 5 * MINUTE);
  rows.get(young).createdAt = new Date(Date.now() - 5 * MINUTE + 5000);
  await cleanupOldFiles();
  assert.deepEqual([...rows.keys()], [young]);
  assert.deepEqual([...blobs.keys()], [String(rows.get(young).gridFsId)]);
});

test("cleanup removes records from before the change, whose ID is an ObjectId", async () => {
  const old = { _id: new mongoose.Types.ObjectId(), gridFsId: new mongoose.Types.ObjectId(), createdAt: new Date(0) };
  rows.set(String(old._id), old);
  blobs.set(String(old.gridFsId), {});
  await cleanupOldFiles();
  assert.ok(FileMeta.collection.deleteOne.mock.calls.at(-1).arguments[0]._id instanceof mongoose.Types.ObjectId);
  assert.equal(rows.size + blobs.size, 0);
});

for (const step of ["deleteChunks", "deleteFile"]) {
  test(`cleanup keeps the record when ${step} fails and finishes on the next run`, async () => {
    await upload();
    rows.get(ID).createdAt = new Date(Date.now() - 6 * MINUTE);
    failing = { [step]: new Error("network") };
    await cleanupOldFiles();
    assert.equal(rows.size, 1);
    assert.equal((await info()).status, 404, "still expired for everyone");
    failing = {};
    await cleanupOldFiles();
    assert.equal(rows.size + blobs.size, 0);
  });
}

test("one upload that cannot be deleted does not hold up the others", async () => {
  await upload();
  await upload("f".repeat(32));
  for (const row of rows.values()) row.createdAt = new Date(0);
  let first = true;
  failing = {
    get deleteChunks() {
      const error = first && new Error("network");
      first = false;
      return error;
    },
  };
  await cleanupOldFiles();
  assert.deepEqual([...rows.keys()], [ID]);
});

test("cleanup never runs twice at once", async () => {
  const finds = () => FileMeta.collection.find.mock.callCount();
  const before = finds();
  await Promise.all([cleanupOldFiles(), cleanupOldFiles()]);
  assert.equal(finds() - before, 1);
  failing = { find: new Error("down") };
  await assert.rejects(cleanupOldFiles());
  failing = {};
  await cleanupOldFiles();
  assert.equal(finds() - before, 3, "a failed run does not block the next");
});

// ---- The browser module against the real routes

const sendItem = async (code, item) => {
  const secret = await e2e.deriveSecret(code);
  const r = await upload(await e2e.lookupIdFor(secret), await e2e.encrypt(secret, item));
  return { secret, status: r.status, body: await r.text() };
};
const receive = async (secret) => {
  const { files } = await (await info(await e2e.lookupIdFor(secret))).json();
  const data = await (await fetch(`${base}/download/file/${files[0].gridFsId}`)).blob();
  return e2e.decrypt(secret, data);
};

test("the typed code and the link open the same upload, as often as wanted", async () => {
  const text = "Hello 👋🏽\r\nسلام دنیا";
  const code = e2e.generateCode();
  const { secret } = await sendItem(code, packText(text));
  const link = `https://airbeam.example/${e2e.buildFragment(secret)}`;

  const typed = await e2e.deriveSecret(e2e.formatCode(code).toLowerCase());
  const linked = e2e.parseFragment(new URL(link).hash);
  for (const key of [typed, linked, typed]) assert.equal((await receive(key)).text, text);
});

test("code, secret, name, type and content appear in no record, stored file, response or log", async () => {
  const code = e2e.generateCode();
  const file = new File(["FINDME-CONTENT"], "FINDME-NAME.html", { type: "text/x-findme-type" });
  const { secret, body } = await sendItem(code, await packEntries([{ file, path: file.name }]));
  const again = await sendItem(code, packText("FINDME-CONTENT")); // a conflict, with its own reply and log
  assert.equal(again.status, 409);
  const listed = await (await info(await e2e.lookupIdFor(secret))).text();
  const [stored] = blobs.values();
  const everything = [
    JSON.stringify([...rows.values()]), stored.filename, JSON.stringify(stored.options ?? null),
    stored.bytes.toString("latin1"), body, again.body, listed, logs.join("\n"),
  ].join("\n");
  assert.match(everything, /airbeam\.bin/);
  const raw = Buffer.from(secret);
  const secrets = [code, e2e.formatCode(code), raw.toString("base64url"), raw.toString("base64"), raw.toString("hex"),
    raw.toString("latin1"), "FINDME", "findme"];
  for (const s of secrets) assert.equal(everything.includes(s), false, s);
});

test("a folder arrives as one zip with every file", async () => {
  const entries = ["d/a.txt", "d/sub/b.txt", "../c.txt"].map((path) => ({ path, file: new File([path], "x") }));
  const { secret } = await sendItem(e2e.generateCode(), await packEntries(entries));
  const got = await receive(secret);
  assert.equal(got.kind, "zip");
  const { default: JSZip } = await import("../../frontend/node_modules/jszip/lib/index.js");
  const zip = await JSZip.loadAsync(await got.blob.arrayBuffer());
  assert.deepEqual(Object.keys(zip.files).sort(), ["c.txt", "d/a.txt", "d/sub/b.txt"]);
  assert.equal(await zip.file("d/sub/b.txt").async("string"), "d/sub/b.txt");
});

test("after a download that arrives damaged, a second try still works", async () => {
  const { secret } = await sendItem(e2e.generateCode(), packText("still here"));
  const [stored] = blobs.values();
  const good = stored.bytes;
  stored.bytes = good.subarray(0, -1);
  await assert.rejects(receive(secret), { code: "damaged" });
  stored.bytes = good;
  assert.equal((await receive(secret)).text, "still here");
});
