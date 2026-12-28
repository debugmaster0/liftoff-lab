"""Shrink the NASA imagery so everything fits in one offline HTML file."""
import sys
from pathlib import Path

from PIL import Image

root = Path(__file__).resolve().parent.parent
src = root / "node_modules/three-globe/example/img"
out = root / "src/assets"
for name, source, size, quality in (
    ("earth-day.jpg", "earth-blue-marble.jpg", (4096, 2048), 74),
    ("earth-night.jpg", "earth-night.jpg", (2048, 1024), 74),
    ("earth-water.jpg", "earth-water.png", (1024, 512), 70),
    ("stars.jpg", "night-sky.png", (2048, 1024), 72),
):
    Image.open(src / source).convert("RGB").resize(size).save(out / name, quality=quality, optimize=True)
if len(sys.argv) > 1:
    (out / "moon.jpg").write_bytes(Path(sys.argv[1]).read_bytes())
