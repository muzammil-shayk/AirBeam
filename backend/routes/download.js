import express from "express";
import mongoose from "mongoose";
import { GridFSBucket } from "mongodb";
import FileMeta from "../models/FileMeta.js";
import { describeError } from "../utils/lookupId.js";
import { isExpired } from "../utils/ttl.js";

const router = express.Router();

const isAvailable = (meta) => !meta.pending && !isExpired(meta);

// Route to get what is stored under a lookup ID
router.get("/info/:lookupId", async (req, res) => {
  const { lookupId } = req.params;

  try {
    const fileMetas = (await FileMeta.find({ _id: lookupId })).filter(isAvailable);

    if (fileMetas.length === 0) {
      return res
        .status(404)
        .json({ message: "Files not found or key is invalid." });
    }

    res.json({ files: fileMetas });
  } catch (error) {
    console.error("Info route error:", describeError(error, lookupId));
    res.status(500).json({ message: "Server error." });
  }
});

// Route to handle individual file downloads using GridFS ID
router.get("/file/:gridFsId", async (req, res) => {
  const { gridFsId } = req.params;

  if (!mongoose.isObjectIdOrHexString(gridFsId)) {
    return res.status(404).json({ message: "File not found." });
  }

  try {
    // Find the file metadata using the GridFS ID
    const fileMeta = await FileMeta.findOne({ gridFsId });

    if (!fileMeta || !isAvailable(fileMeta)) {
      return res.status(404).json({ message: "File not found." });
    }

    const db = mongoose.connection.db;
    const bucket = new GridFSBucket(db, { bucketName: "uploads" });

    // Open a download stream using the GridFS ID from the metadata
    const objectId = new mongoose.Types.ObjectId(gridFsId);
    const downloadStream = bucket.openDownloadStream(objectId);

    const filename = encodeURIComponent(fileMeta.originalName);
    const contentType = fileMeta.contentType || "application/octet-stream";

    res.set({
      "Content-Type": contentType,
      "Content-Disposition": `attachment; filename="${filename}"; filename*=UTF-8''${filename}`,
    });

    downloadStream.pipe(res);

    downloadStream.on("error", (err) => {
      console.error("GridFS download stream error:", err);
      if (!res.headersSent) {
        res
          .status(500)
          .json({ message: "An error occurred while streaming the file." });
      } else {
        // Part of it is already sent: break the connection, or the browser waits forever.
        res.destroy();
      }
    });
  } catch (error) {
    console.error("Download route error:", error);
    if (!res.headersSent) {
      res.status(500).json({ message: "Server error." });
    }
  }
});

export default router;
