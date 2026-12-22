import React, { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import { COMMON } from "../content.js";
import { copyText } from "../lib/copyText.js";

const CopyButton = ({ value, label, onFail, soft = false }) => {
  const [copied, setCopied] = useState(false);
  const timer = useRef(null);

  useEffect(() => () => clearTimeout(timer.current), []);

  const copy = async () => {
    const ok = await copyText(value);
    setCopied(ok);
    clearTimeout(timer.current);
    if (ok) timer.current = setTimeout(() => setCopied(false), 2000);
    onFail(!ok);
  };

  const Icon = copied ? Check : Copy;
  return (
    <button type="button" className={soft ? "btn btn--soft" : "btn"} onClick={copy}>
      <Icon size={20} aria-hidden="true" />
      <span aria-live="polite">{copied ? COMMON.copied : label}</span>
    </button>
  );
};

export default CopyButton;
