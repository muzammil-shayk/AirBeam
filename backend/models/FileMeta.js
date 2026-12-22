import mongoose from "mongoose";
import { deleteGridFSFile } from "../utils/gridfs.js";

const fileMetaSchema = new mongoose.Schema(
  {
    // The lookup ID. MongoDB always keeps _id unique, so two uploads cannot share one.
    // Mixed, because records from before end-to-end encryption have an ObjectId here.
    _id: { type: mongoose.Schema.Types.Mixed, required: true },
    // The real name and type are inside the ciphertext. These are the same for every upload.
    originalName: { type: String, default: "airbeam.bin" },
    contentType: { type: String, default: "application/octet-stream" },
    size: { type: Number, required: true }, // of the ciphertext
    gridFsId: { type: mongoose.Schema.Types.ObjectId, required: true },
    pending: Boolean, // set until the blob is completely stored
    createdAt: { type: Date, default: Date.now },
  },
  {
    versionKey: false,
    // Every response serializes through this list. Older records also hold an IP: never sent.
    toJSON: {
      transform: (doc, { _id, originalName, contentType, size, gridFsId, createdAt }) => ({
        lookupId: _id,
        originalName,
        contentType,
        size,
        gridFsId,
        createdAt,
      }),
    },
  }
);

// The bytes go first: if that fails the record stays, and the next cleanup tries again.
fileMetaSchema.pre("deleteOne", { document: true, query: false }, async function () {
  await deleteGridFSFile(this.gridFsId);
});

const FileMeta = mongoose.model("FileMeta", fileMetaSchema);

export default FileMeta;
