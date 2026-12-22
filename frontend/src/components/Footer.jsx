import React from "react";
import logo from "../assets/airbeamlogo.svg";
import { FOOTER } from "../content.js";

const Footer = () => (
  <footer className="footer">
    <div className="footer__inner">
      <div>
        <img
          src={logo}
          alt="AirBeam"
          width="304"
          height="92"
          loading="lazy"
          className="footer__logo"
        />
        <p className="footer__tagline">{FOOTER.tagline}</p>
      </div>
      <nav aria-label={FOOTER.linksLabel}>
        <ul className="footer__links">
          {FOOTER.links.map(({ label, href }) => (
            <li key={label}>
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="footer__link"
              >
                {label}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <p className="footer__legal">{FOOTER.copyright}</p>
    </div>
  </footer>
);

export default Footer;
