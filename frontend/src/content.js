// All visible copy lives here. Components import it; they hold no sentences of their own.

export const LIMITS = {
  maxFiles: 1000,
  maxBytes: 200 * 1024 * 1024,
  // Received text above this size is offered as a download only.
  maxTextPreview: 1024 * 1024,
  // Above this size the receiver is asked before the download starts (mobile data).
  autoDownload: 5 * 1024 * 1024,
  keyLength: 12,
  lifetimeMs: 5 * 60 * 1000,
};

const KEY_CHARS = `${LIMITS.keyLength} characters`;

const plural = (n, one, many = `${one}s`) =>
  `${n.toLocaleString("en")} ${n === 1 ? one : many}`;

export const COMMON = {
  skip: "Skip to content",
  expiresIn: "Expires in",
  expired: "Expired",
  lastMinute: "Less than a minute left.",
  copied: "Copied",
};

export const NAV = {
  label: "Main",
  upload: "Send",
  download: "Receive",
};

export const UPLOAD = {
  title: "Drop it here, open it there.",
  sub: "Files, folders or text, locked in your browser and deleted after 5 minutes. No login.",
  modesLabel: "What do you want to send?",
  modes: { files: "Files", folder: "Folder", text: "Text" },
  pick: {
    files: {
      title: "Drop files here",
      titleTouch: "Pick your files",
      button: "Choose files",
      more: "Add files",
      hint: "Up to 1000 files, 200\u00a0MB in total.",
      hintTouch: "Up to 1000 files, 200\u00a0MB in total.",
    },
    folder: {
      title: "Drop a folder here",
      titleTouch: "Pick a folder",
      button: "Choose folder",
      more: "Add folder",
      hint: "In the window that opens, click the folder once, then confirm.",
      hintTouch: "In the window that opens, go to the folder, then confirm.",
    },
  },
  dropVeil: "Drop to add",
  reading: "Reading the folder…",
  stagedLabel: "Ready to send",
  fileCount: (n) => plural(n, "file"),
  sizeOf: (size, max) => `${size} of ${max}`,
  removeFile: (name) => `Remove ${name}`,
  removeFolder: (name) => `Remove folder ${name}`,
  textLabel: "Text to send",
  textPlaceholder: "Type or paste a note, a link, an address…",
  textKeys: "Enter to send, Shift+Enter for a new line",
  textCount: (n) => plural(n, "character"),
  sendFiles: (n) => `Send ${plural(n, "file")}`,
  sendText: "Send text",
  // One label per stage reported by send in lib/api.js.
  stages: {
    packing: (percent) => `Packing… ${percent}%`,
    locking: (percent) => `Locking… ${percent}%`,
    sending: (percent) => `Sending… ${percent}%`,
    finishing: () => "Finishing…",
  },
  errors: {
    tooManyFiles: "That is more than 1000 files. Remove some, or zip them first.",
    tooBig: "That is more than 200\u00a0MB. Remove something and try again.",
    textTooBig: "This text is over 200\u00a0MB. Shorten it to send it.",
    textEmpty: "Type or paste some text first.",
    emptyFolder: "There is nothing to send in that folder. Choose one with files in it.",
    noFolder: "No folder was added. Empty folders cannot be sent.",
    duplicate: "Those files are already in the list.",
    unreadable: "That folder could not be read. Try again, or choose it with the button.",
    server: "The server could not save that. Nothing was lost here, try again.",
    network: "AirBeam could not be reached. Check your connection and try again.",
    device: "A file could not be read. It may have been moved or changed: remove it and add it again.",
  },
};

export const KEY = {
  title: "Ready to pick up.",
  sub: (host) => `Scan the code, or type the key at ${host}`,
  titleExpired: "This key has expired.",
  subExpired: "What you sent no longer opens. Send it again to get a new key.",
  sent: {
    text: "Your text is sent",
    file: "Your file is sent",
    zip: "Sent as one ZIP",
  },
  qrTitle: "QR code",
  qrDrawing: "Drawing the QR code…",
  qrFailed: "The QR code did not load. The key and the link work on their own.",
  keyLabel: "Key",
  copy: "Copy key",
  copyLink: "Copy link",
  copyFailed: "Copying was blocked. Use the QR code, or type the key on the other device.",
  again: "Send something else",
};

const TYPES = { image: "Image", video: "Video", audio: "Audio", text: "Text file" };

export const DOWNLOAD = {
  titleIdle: "Got a key?",
  subIdle: `Type the ${KEY_CHARS} shown on the other screen.`,
  inputLabel: "Key",
  inputHint: "Or scan the QR code on that screen with your camera. A pasted link works here too.",
  open: "Open",
  // One label per stage reported by fetchItem in lib/api.js.
  stages: {
    opening: () => "Opening…",
    downloading: (percent) => `Downloading… ${percent}%`,
    unlocking: (percent) => `Unlocking… ${percent}%`,
  },
  titleOpening: "One moment.",
  subOpening: "Your browser fetches it and unlocks it.",
  titleAsk: "Ready to download.",
  subAsk: "It is a big one, so nothing downloads until you start it.",
  lockedName: "Locked transfer",
  lockedMeta: (size) => `About ${size}. Name and type show after the download.`,
  download: "Download",
  cancel: "Cancel",
  titles: {
    text: "Your text is here.",
    file: "Your file is ready.",
    zip: "Your ZIP is ready.",
  },
  subKey: (key) => `Unlocked in this browser with key ${key.replaceAll("-", "\u2060-\u2060")}`, // never split over two lines
  subLink: "Unlocked in this browser with your link.",
  titleExpired: "This key has expired.",
  subExpired: "It no longer opens. Ask for a new key.",
  textLabel: "Received text",
  textTooBig: "This text is too long to show here. Save it as a file to read it.",
  copyText: "Copy text",
  copyFailed: "Copying was blocked. The text is selected, so copy it yourself.",
  saveText: "Save as file",
  save: "Save file",
  saveAgain: "Save again",
  typeOf: (extension, type) =>
    extension ? `${extension.toUpperCase()} file` : (TYPES[type.split("/")[0]] ?? "File"),
  retry: "Try again",
  again: "Enter another key",
  short: `A key has ${KEY_CHARS}. Check it and try again.`,
  badLetter: "A key never has the letter U in it. Check it and try again.",
  // [title, text]: as the heading for a link, as one message under the field for a typed key.
  problems: {
    notFound: ["Nothing was found.", "It may have expired, or there is a typo in it. Ask for a new one."],
    damaged: [
      "This could not be unlocked.",
      "It was damaged on the way, or the key does not fit. Ask the sender to send it again.",
    ],
    unsupported: [
      "This page cannot open that.",
      "It was sent with another version of AirBeam. Reload this page and try the key again.",
    ],
    network: ["AirBeam could not be reached.", "Check your connection and try again."],
    server: ["The server had a problem.", "Nothing was lost. Wait a moment and try again."],
    device: [
      "This device could not open it.",
      "It may be short of memory or storage. Free some up and try again.",
    ],
    oldLink: [
      "This link no longer works.",
      "AirBeam links have changed. Ask the sender for a new link, or type a new key.",
    ],
    brokenLink: [
      "Part of this link is missing.",
      "Copy the whole link and open it again, or type the key.",
    ],
  },
};

// Without Web Crypto nothing can be locked or unlocked.
export const BLOCKED = {
  address: {
    title: "AirBeam needs a secure address.",
    text: "It locks everything in your browser, and browsers allow that only on addresses that start with https://. Open AirBeam from one of those.",
  },
  browser: {
    title: "This browser is too old for AirBeam.",
    text: "It has no way to lock files. Update it, or open AirBeam in another browser.",
  },
};

export const HOME_SCREEN = {
  title: "Add AirBeam to your home screen",
  ios: "Tap Share, then Add to Home Screen.",
  android: "Tap the menu (three dots), then Add to Home screen or Install app.",
  generic: "Open your browser menu and choose Add to Home screen.",
  dismiss: "Dismiss",
};

export const HOW = {
  title: "From one screen to another in three steps",
  steps: [
    {
      title: "Put it in",
      text: "Files, a whole folder, or text you paste. Your browser locks it before it leaves.",
    },
    {
      title: "Pass on the key",
      text: `The other person scans the QR code or types ${KEY_CHARS}.`,
    },
    {
      title: "It clears itself",
      text: "Anyone with the key can download it, as often as they like, for 5 minutes. Then it is deleted.",
    },
  ],
  sampleKey: "K7RMQ2XA9B3C",
};

export const FEATURES = {
  title: "Free file, folder and text sharing without a login",
  items: [
    {
      title: "Text, without making a file",
      description:
        "Paste a link, an address or a page of notes. It opens as text on the other device, with a copy button.",
    },
    {
      title: "Whole folders",
      description:
        "Send a folder as it is. It arrives as one ZIP with every subfolder in place.",
    },
    {
      title: "Phone to computer, and back",
      description:
        "It runs in the browser on both ends. Scan the QR code from a phone, or type the key on a computer.",
    },
    {
      title: "No login, no email",
      description:
        "Nobody signs up to send and nobody signs up to receive. The key is all you need.",
    },
    {
      title: "Up to 200\u00a0MB at once",
      description:
        "As many as 1000 files per key. Several files are packed into one ZIP for you.",
    },
    {
      title: "One key, any number of people",
      description:
        "Anyone with the key or the link can download until the 5 minutes end, so share it only with people it is meant for.",
    },
    {
      title: "Locked from end to end",
      description:
        "Your browser encrypts everything before it is sent, names included. The server stores only the locked copy, never gets the key, and cannot read it.",
    },
    {
      title: "What the server does see",
      description:
        "Roughly how big a transfer is and when it was sent. Like any website, it also sees the IP addresses that connect to it.",
    },
  ],
};

export const FOOTER = {
  tagline: "No-login sharing for files, folders and text.",
  copyright: "© 2026 Developed by M. Muzammil. All rights reserved.",
  linksLabel: "M. Muzammil elsewhere",
  links: [
    {
      label: "LinkedIn",
      href: "https://www.linkedin.com/in/muhammad-muzammil-8771a4309/",
    },
    { label: "GitHub", href: "https://github.com/muzammil-shayk" },
    { label: "Portfolio", href: "https://m-muzammil.dev" },
  ],
};
