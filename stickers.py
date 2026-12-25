"""Writes private/stickers.html: one QR sticker per machine. Run: uv run --with qrcode python stickers.py
The key is made once and reused, so reprinting never breaks stickers already on the machines."""
import base64, io, os, re, secrets
from pathlib import Path
import qrcode
from qrcode.image.svg import SvgPathImage

SITE = "https://yajatghule.github.io/hostel-washers/"
here = Path(__file__).parent
floors = [int(n) for n in re.search(r"FLOORS = \[([\d, ]+)\]", (here / "core.js").read_text())[1].split(",")]
folder = here / "private"
folder.mkdir(exist_ok=True)
key_file = folder / "key.txt"
if not key_file.exists():
    key_file.touch(mode=0o600)
    key_file.write_text(secrets.token_urlsafe(18))
key = key_file.read_text().strip()

cards = ""
for floor, count in enumerate(floors, 1):
    for machine in range(1, count + 1):
        out = io.BytesIO()
        qrcode.make(f"{SITE}#{key}.{floor}.{machine}", image_factory=SvgPathImage, border=4).save(out)
        cards += (f'<div><img alt="" src="data:image/svg+xml;base64,{base64.b64encode(out.getvalue()).decode()}">'
                  f"<h2>Floor {floor}, Machine {machine}</h2><p>Scan when you start and when you take your clothes out</p></div>")
(folder / "stickers.html").write_text(
    '<!doctype html><meta charset="utf-8"><title>Stickers</title><style>@page{size:A4;margin:10mm}'
    "body{font:14px system-ui,sans-serif;margin:0;display:grid;grid-template-columns:1fr 1fr;gap:6mm;color:#000;background:#fff}"
    "div{border:1px dashed #888;padding:5mm;text-align:center;break-inside:avoid}img{width:60mm}h2{margin:0}p{margin:2mm 0 0}</style>" + cards)
print(f"{sum(floors)} stickers in {folder / 'stickers.html'}")
