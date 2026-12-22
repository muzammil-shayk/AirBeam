import React from "react";
import logo from "../assets/airbeamlogo.svg";
import { NAV } from "../content.js";

const Navbar = ({ currentPage, onPageChange }) => (
  <header className="nav">
    <img src={logo} alt="AirBeam" width="304" height="92" className="logo" />
    {onPageChange && (
      <nav
        className="nav__pages"
        aria-label={NAV.label}
        data-last={currentPage === "download" ? "" : undefined}
      >
        <span className="nav__ground" aria-hidden="true" />
        {["upload", "download"].map((page) => (
          <button
            key={page}
            type="button"
            className="nav__page"
            onClick={() => onPageChange(page)}
            aria-current={currentPage === page ? "page" : undefined}
          >
            {NAV[page]}
          </button>
        ))}
      </nav>
    )}
  </header>
);

export default Navbar;
