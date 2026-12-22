import React, { useEffect, useState } from "react";
import { Check } from "lucide-react";
import CopyButton from "./CopyButton.jsx";
import CountdownTimer from "./CountdownTimer.jsx";
import KeyTiles from "./KeyTiles.jsx";
import { KEY } from "../content.js";
import { formatCode } from "../lib/e2e.js";
import { origins } from "../lib/origins.js";

const QR_URL = `${origins(import.meta.env).qr}/embed`;

// AirQR draws the code inside its own frame. The link travels after the "#", which browsers never
// send to a server. A frame does not report a failure, so the note lies underneath: the drawn code covers it.
const QrCode = ({ link }) => {
  const [late, setLate] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setLate(true), 8000);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div className="qr">
      <p className="qr__note" aria-hidden="true">
        {late ? KEY.qrFailed : KEY.qrDrawing}
      </p>
      <iframe
        src={`${QR_URL}#data=${encodeURIComponent(link)}&color=%23000000&margin=2`}
        sandbox="allow-scripts"
        referrerPolicy="no-referrer"
        title={KEY.qrTitle}
      />
    </div>
  );
};

// sent: { code, fragment, createdAt, kind }
const KeyCard = ({ sent, onExpire, onAgain }) => {
  const [copyFailed, setCopyFailed] = useState(false);
  const { code, fragment, createdAt, kind } = sent;
  const link = `${window.location.origin}/${fragment}`;

  return (
    <div className="card card--key">
      {/* A new link is a new frame: changing src would add a step to the browser history. */}
      <QrCode key={link} link={link} />
      <div className="stack">
        <p className="sent">
          <Check size={20} aria-hidden="true" />
          {KEY.sent[kind]}
        </p>
        <KeyTiles value={code} label={KEY.keyLabel} />
        <CountdownTimer key={createdAt} createdAt={createdAt} onExpire={onExpire} />
        <div className="actions">
          <CopyButton value={formatCode(code)} label={KEY.copy} onFail={setCopyFailed} />
          <CopyButton value={link} label={KEY.copyLink} onFail={setCopyFailed} soft />
        </div>
        <button type="button" className="btn btn--plain" onClick={onAgain}>
          {KEY.again}
        </button>
        <p role="status" className="note" data-tone="error">
          {copyFailed ? KEY.copyFailed : ""}
        </p>
      </div>
    </div>
  );
};

export default KeyCard;
