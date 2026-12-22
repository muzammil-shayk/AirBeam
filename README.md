# AirBeam

Share files, a folder or pasted text without an account. Everything is encrypted in your browser and stops opening after 5 minutes.

<https://airbeam.onrender.com>

## Features

- Send files, a whole folder or pasted text: up to 1000 files, 200 MB in total.
- Several files or a folder are zipped in the sender's browser.
- End-to-end encrypted with AES-256-GCM.
- Share a 12-character key (`XXXX-XXXX-XXXX`), a link or a QR code.
- Anyone with the key or link can download as often as they like for 5 minutes.

## Stack

- **Frontend:** React, Vite, Tailwind CSS, Axios, JSZip, Lucide icons, Web Crypto.
- **Backend:** Node.js, Express, Multer, Mongoose, node-cron.
- **Storage:** MongoDB GridFS.
- **QR codes:** [AirQR](https://airqr.vercel.app).

## Quick start

You need Node.js, npm and a MongoDB database. There is no root `package.json`, so install each folder separately.

```bash
git clone https://github.com/muzammil-shayk/AirBeam.git
cd AirBeam
(cd backend && npm install)
(cd frontend && npm install)
```

Create `backend/.env`:

```env
MONGO_URI=your_mongodb_connection_string
PORT=5001
```

Create `frontend/.env.local`. Without it, the frontend calls the hosted backend.

```env
VITE_API_URL=http://localhost:5001
```

Run the two servers in separate terminals:

```bash
cd backend && npm run dev
```

```bash
cd frontend && npm run dev
```

Open <http://localhost:5173>. The backend accepts browser requests from that address and from the hosted site only. Encryption needs `https` or `localhost`.

## Security and privacy

- The sender's browser encrypts and the receiver's browser decrypts. File names and contents are encrypted too.
- The server stores only encrypted data, its size and time, and an ID derived from the key. It never receives the key.
- A shared link carries the secret after `#`. Browsers do not send that part to servers.
- The QR code is drawn in your browser by AirQR's `/embed` page, loaded in a frame. AirQR's server does not receive the link.
- After 5 minutes an upload stops opening. A cleanup job runs every minute and deletes the data.
- AirBeam's own database and logs store no IP addresses.

The encryption format is described in [`frontend/src/lib/e2e.js`](frontend/src/lib/e2e.js).

### Limits

- Anyone who has the key or link can open the content.
- You have to trust the code that AirBeam and AirQR serve to your browser.
- The hosting provider sees visitors' IP addresses.
- The server sees when something was uploaded and its size. Small items are padded, so their size is only approximate.

## Licence

MIT. See [LICENSE](LICENSE).
