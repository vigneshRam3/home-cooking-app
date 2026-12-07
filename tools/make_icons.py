"""Generate simple PNG icons (green square with a white bowl shape) with the standard library only."""
import struct
import zlib
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "web"
GREEN, WHITE = (11, 93, 30), (255, 255, 255)


def png(size: int) -> bytes:
    rows = []
    cx, cy, r = size / 2, size * 0.46, size * 0.28
    for y in range(size):
        row = bytearray([0])
        for x in range(size):
            dx, dy = x - cx, y - cy
            in_bowl = dy >= 0 and dx * dx + dy * dy <= r * r
            in_rim = abs(dy) <= size * 0.025 and abs(dx) <= r * 1.1
            in_base = size * 0.74 <= y <= size * 0.78 and abs(dx) <= r * 0.5
            row += bytes(WHITE if (in_bowl or in_rim or in_base) else GREEN)
        rows.append(bytes(row))
    raw = b"".join(rows)

    def chunk(tag: bytes, data: bytes) -> bytes:
        c = struct.pack(">I", len(data)) + tag + data
        return c + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))


for s in (192, 512):
    (OUT / f"icon-{s}.png").write_bytes(png(s))
    print("wrote", f"icon-{s}.png")
