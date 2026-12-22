import mongoose from "mongoose";

// Deletes one stored file. Throws on failure and can be repeated: GridFSBucket.delete() removes
// the file entry before the chunks, so after a failure in between it reports "not found".
export const deleteGridFSFile = async (gridFsId) => {
  const { db } = mongoose.connection;
  await db.collection("uploads.chunks").deleteMany({ files_id: gridFsId });
  await db.collection("uploads.files").deleteOne({ _id: gridFsId });
};
