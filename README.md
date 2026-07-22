# QR FileDrop

Send a file from a computer to an iPhone (or vice versa, in principle) with no
network connection, cable, or app install — the file is encoded as a looping
sequence of QR codes ("QR video") on one screen and decoded by the other
device's camera in the browser.

Useful when the two devices can't otherwise reach each other: different
Wi-Fi networks, no Bluetooth pairing, air-gapped machines, corporate networks
that block AirDrop/local discovery, etc. Everything runs client-side —
nothing is uploaded anywhere.

## How it works

1. **Send** (`send.html`): pick a file. It's split into chunks small enough
   to fit in a single QR code, each tagged with an index, plus one metadata
   frame (file name, size, chunk count, and a CRC32 checksum of the whole
   file). The frames are rendered on a `<canvas>` in a loop.
2. **Receive** (`receive.html`): the browser requests camera access
   (`getUserMedia`), grabs frames, and runs [jsQR](https://github.com/cozmo/jsQR)
   to decode whatever QR code is currently on screen. Chunks are collected by
   index — order doesn't matter and duplicates are ignored — until every
   chunk has been seen at least once across the sender's loop.
3. Once complete, the file is reassembled, its CRC32 is checked against the
   metadata frame, and a "Save file" link (an object URL with the original
   filename) appears.

See `js/protocol.js` for the exact wire format.

## Usage

1. Open this site on **both** devices (same URL — see hosting below).
2. On the sending device: **Send** → choose file → hold the screen steady
   facing the other device's camera.
3. On the receiving device (e.g. iPhone, in Safari): **Receive** → **Start
   camera** → allow camera access → point it at the sending screen.
4. Watch the progress bar. When it hits 100%, tap **Save file**.

### Tuning for reliability

The Send page exposes two sliders:

- **Bytes per QR frame** (default 700): smaller values produce simpler QR
  codes that scan more reliably from a distance or with an older camera, at
  the cost of needing more frames (more loop time) for the same file.
- **Frame interval** (default 150ms): how long each QR code stays on screen.
  Increase this if the receiver's progress stalls or seems to be missing
  frames.

There's no way to test actual camera-to-screen scanning without physical
hardware, so these defaults are a starting point, not a guarantee — if
scanning is unreliable in practice, favor smaller/slower frames first.

## Hosting on GitHub Pages

This is a fully static site (no build step). To serve it:

1. On GitHub: **Settings → Pages → Source → Deploy from a branch**, branch
   `main`, folder `/ (root)`, then Save.
2. Wait ~1 minute, then open the URL GitHub shows there (something like
   `https://<username>.github.io/<repo>/`) on both devices.

HTTPS is required for camera access in Safari — GitHub Pages provides this
automatically, so no other setup is needed.

## Limitations

- Practical for files up to roughly a few megabytes; every extra chunk adds
  one more frame the sender has to loop through and the receiver has to
  catch, so very large files become slow rather than failing outright.
- One-directional per session (this build): computer → iPhone. The same
  pages would work in reverse (iPhone shows codes, computer's webcam scans)
  but that flow isn't wired up here.
- Requires reasonably steady framing/lighting for the receiving camera —
  motion blur or glare on the sender's screen will just show up as missed
  frames, which the receiver quietly skips and picks up on the next loop.

## Third-party code

- `js/vendor/qrcode.js` — [kazuhikoarase/qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT)
- `js/vendor/jsQR.js` — [cozmo/jsQR](https://github.com/cozmo/jsQR) (MIT)

Their license files are alongside them in `js/vendor/`.
