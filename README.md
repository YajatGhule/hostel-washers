# Hostel washing machines

Scan the QR sticker on a machine to start a timer, see how long is left, or mark it empty.
The plain link shows every machine by floor (no numbers). The page is static (GitHub Pages). A small function with a Postgres table (Neon) remembers which machines are busy.

- Change floors in `core.js` (`FLOORS`), then run `uv run --with "qrcode[pil]" python stickers.py`. It writes
  `private/stickers.html` to print and `private/seed.sql` for the database. Existing stickers keep working.
- `private/` holds the sticker key. It is never committed. Anyone who scans one sticker can update every machine.
- People save a phone number once. It is tied to one browser on one phone, not verified, and shown while they use a machine.
- Backend: run `server/schema.sql` and `private/seed.sql`, deploy `pnpm bundle` output, put its address in `config.js`.
- Tests: `pnpm install && pnpm test`
- "Notify me" uses ntfy.sh. There are no automatic WhatsApp messages, only a share button.
