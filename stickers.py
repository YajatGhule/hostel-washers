"""Writes private/stickers.html (a sheet) and private/qr/*.png (one per machine). Run: uv run --with "qrcode[pil]" python stickers.py
The key is made once and reused, so reprinting never breaks stickers already on the machines."""
import base64, hashlib, io, re, secrets
from pathlib import Path
import qrcode
from PIL import Image, ImageDraw, ImageFont
from qrcode.image.svg import SvgPathImage

SITE = "https://yajatghule.github.io/hostel-washers/"
here = Path(__file__).parent
floors = [int(n) for n in re.search(r"FLOORS = \[([\d, ]+)\]", (here / "core.js").read_text())[1].split(",")]
folder = here / "private"
(folder / "qr").mkdir(parents=True, exist_ok=True)
key_file = folder / "key.txt"
if not key_file.exists():
    key_file.touch(mode=0o600)
    key_file.write_text(secrets.token_urlsafe(18))
key = key_file.read_text().strip()

cards, rows = "", []
for floor, count in enumerate(floors, 1):
    for machine in range(1, count + 1):
        topic = "ww-" + hashlib.sha256(f"{key}|{floor}|{machine}".encode()).hexdigest()[:32]
        rows.append(f"('{topic}', 'Floor {floor}, Machine {machine}')")
        out = io.BytesIO()
        qrcode.make(f"{SITE}#{key}.{floor}.{machine}", image_factory=SvgPathImage, border=4).save(out)
        code = qrcode.make(f"{SITE}#{key}.{floor}.{machine}", box_size=24, border=4).convert("L")
        card = Image.new("L", (code.width, code.height + 150), 255)
        card.paste(code, (0, 0))
        draw = ImageDraw.Draw(card)
        draw.text((code.width / 2, code.height - 20), f"Floor {floor}, Machine {machine}", 0, ImageFont.load_default(76), "mt")
        draw.text((code.width / 2, code.height + 80), "Scan when you start and when you take clothes out", 0, ImageFont.load_default(36), "mt")
        card.save(folder / "qr" / f"floor-{floor}-machine-{machine}.png")
        cards += (f'<div><img alt="" src="data:image/svg+xml;base64,{base64.b64encode(out.getvalue()).decode()}">'
                  f"<h2>Floor {floor}, Machine {machine}</h2><p>Scan when you start and when you take your clothes out</p></div>")
(folder / "stickers.html").write_text(
    '<!doctype html><meta charset="utf-8"><title>Stickers</title><style>@page{size:A4;margin:10mm}'
    "body{font:14px system-ui,sans-serif;margin:0;display:grid;grid-template-columns:1fr 1fr;gap:6mm;color:#000;background:#fff}"
    "div{border:1px dashed #888;padding:5mm;text-align:center;break-inside:avoid}img{width:60mm}h2{margin:0}p{margin:2mm 0 0}</style>" + cards)
(folder / "seed.sql").write_text("INSERT INTO machines (topic, label) VALUES\n" + ",\n".join(rows) + "\nON CONFLICT DO NOTHING;\n")
print(f"{sum(floors)} stickers in {folder / 'stickers.html'}")
