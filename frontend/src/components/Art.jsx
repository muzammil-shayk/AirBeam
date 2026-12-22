import React from "react";

// Drop zone drawings. The sheets lift while something is dragged over (index.css, .art).
export const FilesArt = () => (
  <svg className="art" viewBox="0 0 120 92" aria-hidden="true">
    <g className="art__left">
      <rect x="21" y="22" width="42" height="56" rx="7" transform="rotate(-12 42 50)" className="art__paper" />
    </g>
    <g className="art__right">
      <rect x="57" y="22" width="42" height="56" rx="7" transform="rotate(12 78 50)" className="art__item" />
    </g>
    <g className="art__top">
      <rect x="37" y="12" width="46" height="62" rx="7" className="art__sheet" />
      <path d="M48 30h24M48 41h24M48 52h13" />
    </g>
  </svg>
);

export const FolderArt = () => (
  <svg className="art" viewBox="0 0 120 92" aria-hidden="true">
    <path d="M18 26a8 8 0 0 1 8-8h18l9 9h41a8 8 0 0 1 8 8v41a8 8 0 0 1-8 8H26a8 8 0 0 1-8-8Z" className="art__back" />
    <g className="art__top">
      <rect x="33" y="22" width="54" height="50" rx="6" className="art__item" />
      <path d="M44 34h32" />
    </g>
    <path d="M12 47a7 7 0 0 1 7-8h82a7 7 0 0 1 7 8l-4 30a8 8 0 0 1-8 7H24a8 8 0 0 1-8-7Z" className="art__sheet" />
  </svg>
);
