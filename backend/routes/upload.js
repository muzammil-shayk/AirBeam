import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import express from "express";
import multer from "multer";
import mongoose from "mongoose";
import { GridFSBucket } from "mongodb";
import FileMeta from "../models/FileMeta.js";
import { describeError, isLookupId } from "../utils/lookupId.js";

const router = express.Router();

// 200MB of content, plus room for what the browser adds: zip entries for up to 1000 files,
// authentication tags, the encrypted manifest.
const MAX_BYTES = (200 + 4) * 1024 * 1024;

// Like multer.memoryStorage(), but keeps the pieces as they arrive. Joining them would hold every
// upload in memory twice.
const pieceStorage = {
  _handleFile(req, file, done) {
    const pieces = [];
    let size = 0;
    file.stream.on("data", (piece) => {
      pieces.push(piece);
      size += piece.length;
    });
    file.stream.on("end", () => done(null, { pieces, size }));
  },
  _removeFile(req, file, done) {
    file.pieces.length = 0;
    done(null);
  },
};

const readForm = multer({
  storage: pieceStorage,
  limits: { fileSize: MAX_BYTES, files: 1, fields: 1, fieldSize: 64 },
}).single("blob");

// Each stored chunk is one round trip to the database, so the default of 255 KB is slow. Larger
// ones need more memory. MongoDB sends at most 16 MB per read, and three of these fit in that.
const CHUNK_BYTES = 5 * 1024 * 1024;

// Hands the pieces over in order and lets go of each, so memory falls while the upload is stored.
function* release(pieces) {
  pieces.reverse(); // taking from the end is cheap, from the front is not
  while (pieces.length > 0) yield pieces.pop();
}

// Chunks are written one at a time. After a failure none can still be on its way, so removing the
// upload misses nothing.
const storeBlob = (gridFsId, { pieces, size }) => {
  const bucket = new GridFSBucket(mongoose.connection.db, { bucketName: "uploads" });
  // The driver allocates a whole chunk up front, so a small upload gets a small one.
  const chunkSizeBytes = Math.min(CHUNK_BYTES, size);
  return pipeline(
    Readable.from(release(pieces)),
    bucket.openUploadStreamWithId(gridFsId, "airbeam.bin", { chunkSizeBytes })
  );
};

// One encrypted blob under an ID made by the sender's browser. The server never learns the
// secret, the name, the type or the content.
router.post(
  "/",
  (req, res, next) => {
    readForm(req, res, (err) => {
      if (!err) return next();
      console.error("Upload refused:", err.message);
      res.status(400).json({ error: "File upload failed", details: err.message });
    });
  },
  async (req, res) => {
    const lookupId = req.body?.lookupId;
    if (!isLookupId(lookupId) || !req.file?.size) {
      return res.status(400).json({ error: "Expected one encrypted blob and its lookup ID" });
    }

    // The record comes first: it claims the ID, and it lets cleanup find the bytes whatever
    // happens while they are being stored.
    let meta;
    try {
      meta = await FileMeta.create({
        _id: lookupId,
        size: req.file.size,
        gridFsId: new mongoose.Types.ObjectId(),
        pending: true,
      });
    } catch (err) {
      if (err.code === 11000) {
        return res.status(409).json({ error: "This lookup ID is already in use" });
      }
      console.error("Upload could not be recorded:", describeError(err, lookupId));
      return res.status(500).json({ error: "Server error" });
    }

    try {
      await storeBlob(meta.gridFsId, req.file);
      meta.pending = undefined;
      meta.createdAt = new Date(); // the five minutes start now
      await meta.save();
      res.json({ file: meta });
    } catch (err) {
      console.error("Upload could not be stored:", describeError(err, lookupId));
      await meta
        .deleteOne()
        .catch((error) => console.error("Left for cleanup:", describeError(error, lookupId)));
      res.status(500).json({ error: "Server error" });
    }
  }
);

export default router;
