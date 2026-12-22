import React, { useEffect, useState } from "react";
import { File as FileIcon, Folder } from "lucide-react";
import { extension, formatBytes } from "../lib/files.js";

// The square in front of a name: a photo, a folder, or the file's extension.
const Badge = ({ name, file, folder }) => {
  const [url, setUrl] = useState(null);

  useEffect(() => {
    if (!file?.type.startsWith("image/")) return;
    const objectUrl = URL.createObjectURL(file);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [file]);

  if (url) return <img src={url} alt="" loading="lazy" className="badge" />;
  return (
    <span className="badge" aria-hidden="true">
      {folder ? <Folder size={22} /> : extension(name) || <FileIcon size={22} />}
    </span>
  );
};

const FileRow = ({ name, size, file, folder = false, detail, children }) => (
  <li className="row">
    <Badge name={name} file={file} folder={folder} />
    <span className="row__text">
      <span className="row__name" title={name}>
        {name}
      </span>
      <span className="row__meta">
        {detail ? `${detail}, ` : ""}
        {formatBytes(size)}
      </span>
    </span>
    {children}
  </li>
);

export default FileRow;
