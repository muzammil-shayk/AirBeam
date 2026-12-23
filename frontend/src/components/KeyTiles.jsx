import React from "react";
import { LIMITS } from "../content.js";
import { formatCode } from "../lib/e2e.js";

// The key as tiles in groups of four, whatever its length. Give it a value to show,
// or `filled` (characters typed so far) when it sits behind the key input, with
// `caret` (the character the input's caret is before) to mark that tile.
const KeyTiles = ({ value = "", label, filled, caret = filled }) => {
  const cells = formatCode(value || "0".repeat(LIMITS.keyLength)).split("");
  return (
    <div className="tiles" style={{ "--cells": cells.length }}>
      {cells.map((char, i) => {
        const index = i - Math.floor(i / 5); // position in the key, dashes not counted
        return char === "-" ? (
          <span key={i} aria-hidden="true" className="tile tile--dash">
            {filled > index ? null : "-"}
          </span>
        ) : (
          <span
            key={i}
            aria-hidden="true"
            className="tile"
            data-next={index === caret ? "" : undefined}
          >
            {value && char}
          </span>
        );
      })}
      {label && (
        <span className="sr-only">
          {label}: {value.split("").join(" ")}
        </span>
      )}
    </div>
  );
};

export default KeyTiles;
