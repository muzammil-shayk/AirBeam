// Real routers and real FileMeta documents. The database is stubbed: no
// connection is opened and no .env is loaded.
import test, { after, before, mock } from "node:test";
import assert from "node:assert/strict";
import { Readable } from "node:stream";
import express from "express";
import mongoose from "mongoose";
import { GridFSBucket } from "mongodb";
import FileMeta from "../models/FileMeta.js";
import downloadRoutes from "../routes/download.js";
import cleanupOldFiles from "../services/cleanup.js";

const MINUTE = 60 * 1000;
const UNDER = 5 * MINUTE - 2000; // age just under the 5-minute lifetime
const OVER = 5 * MINUTE + 1000;

const LOOKUP_ID = "0123456789abcdef0123456789abcdef";
let records = [];
let server, base;

const doc = (fields) =>
  // hydrate, not new: like records read from the database, these keep fields no longer in the schema.
  FileMeta.hydrate({
    _id: LOOKUP_ID,
    originalName: "airbeam.bin",
    size: 2,
    contentType: "application/octet-stream",
    gridFsId: new mongoose.Types.ObjectId(),
    uploaderIP: "203.0.113.9",
    ...fields,
  });
const aged = (ms) => doc({ createdAt: new Date(Date.now() - ms) });

before(() => {
  mongoose.connection.db = { collection: () => ({}) };
  mock.method(FileMeta, "find", async () => records);
  mock.method(FileMeta, "findOne", async () => records[0] ?? null);
  mock.method(GridFSBucket.prototype, "openDownloadStream", () => Readable.from([Buffer.from("hi")]));

  const app = express();
  app.use("/api/download", downloadRoutes);
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}/api`;
});
after(() => server.close());

test("info: a record just under 5 minutes old is returned", async () => {
  records = [aged(UNDER)];
  const r = await fetch(`${base}/download/info/${LOOKUP_ID}`);
  assert.equal(r.status, 200);
  assert.equal((await r.json()).files.length, 1);
});

test("info: a record just over 5 minutes old is not found", async () => {
  records = [aged(OVER)];
  const r = await fetch(`${base}/download/info/${LOOKUP_ID}`);
  assert.equal(r.status, 404);
  assert.deepEqual(await r.json(), { message: "Files not found or key is invalid." });
});

test("file: a record just under 5 minutes old downloads", async () => {
  records = [aged(UNDER)];
  const r = await fetch(`${base}/download/file/${records[0].gridFsId}`);
  assert.equal(r.status, 200);
  assert.equal(await r.text(), "hi");
});

test("file: a record just over 5 minutes old is not found", async () => {
  records = [aged(OVER)];
  const r = await fetch(`${base}/download/file/${records[0].gridFsId}`);
  assert.equal(r.status, 404);
  assert.deepEqual(await r.json(), { message: "File not found." });
});

const CLIENT_FIELDS = ["originalName", "size", "contentType", "gridFsId", "createdAt", "lookupId"];

test("info: an uploaderIP left from an older record is not sent, the fields the app uses are", async () => {
  records = [aged(0)];
  const { files } = await (await fetch(`${base}/download/info/${LOOKUP_ID}`)).json();
  assert.equal("uploaderIP" in files[0], false);
  for (const field of CLIENT_FIELDS) assert.ok(field in files[0], field);
});

test("cleanup deletes exactly what the routes treat as expired", async () => {
  records = [];
  const start = Date.now();
  await cleanupOldFiles();
  const cutoff = FileMeta.find.mock.calls.at(-1).arguments[0].createdAt.$lte.getTime();
  assert.ok(cutoff >= start - 5 * MINUTE && cutoff <= Date.now() - 5 * MINUTE);
});
