import React, { useRef } from "react";
import { FileText, Folder, Type } from "lucide-react";
import { UPLOAD } from "../content.js";

const ICONS = { files: FileText, folder: Folder, text: Type };

const Face = ({ name }) => {
  const Icon = ICONS[name];
  return (
    <>
      <Icon size={20} aria-hidden="true" />
      {UPLOAD.modes[name]}
    </>
  );
};

const ModeTabs = ({ modes, mode, onChange, disabled }) => {
  const refs = useRef({});

  const onKeyDown = (e) => {
    const at = modes.indexOf(mode);
    const to = {
      ArrowRight: (at + 1) % modes.length,
      ArrowLeft: (at - 1 + modes.length) % modes.length,
      Home: 0,
      End: modes.length - 1,
    }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    onChange(modes[to]);
    refs.current[modes[to]]?.focus();
  };

  return (
    <div
      role="tablist"
      aria-label={UPLOAD.modesLabel}
      className="tabs"
      onKeyDown={disabled ? undefined : onKeyDown}
    >
      <span className="tabs__clip" aria-hidden="true">
        <span className="tabs__ground" />
      </span>
      {modes.map((name) => {
        return (
          <button
            key={name}
            ref={(el) => {
              refs.current[name] = el;
            }}
            type="button"
            role="tab"
            id={`tab-${name}`}
            aria-controls="send-panel"
            aria-selected={mode === name}
            tabIndex={mode === name ? 0 : -1}
            disabled={disabled}
            className="tab"
            onClick={() => onChange(name)}
          >
            <Face name={name} />
          </button>
        );
      })}
      {/* The labels again in dark, cut to the white tab: while it glides over a label, each part
          of that label has the colour that reads on what is behind it. */}
      <span className="tabs__ink" aria-hidden="true">
        {modes.map((name) => (
          <span key={name} className="tab">
            <Face name={name} />
          </span>
        ))}
      </span>
    </div>
  );
};

export default ModeTabs;
