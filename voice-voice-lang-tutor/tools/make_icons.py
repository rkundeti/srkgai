"""Generate the PWA / iPhone home-screen icons (no image libraries needed)."""

import struct
import sys
import zlib
from pathlib import Path

BG = (31, 78, 95)
FG = (246, 244, 239)


def inside_mic(x: float, y: float) -> bool:
    """Simple microphone glyph in a 0..1 coordinate space."""
    # Capsule body
    if 0.40 <= x <= 0.60 and 0.20 <= y <= 0.55:
        return True
    for cy in (0.20, 0.55):
        if (x - 0.5) ** 2 + (y - cy) ** 2 <= 0.10**2:
            return True
    # U-shaped holder
    r = ((x - 0.5) ** 2 + (y - 0.50) ** 2) ** 0.5
    if y >= 0.50 and 0.19 <= r <= 0.235:
        return True
    # Stem and base
    if 0.48 <= x <= 0.52 and 0.72 <= y <= 0.82:
        return True
    if 0.38 <= x <= 0.62 and 0.80 <= y <= 0.84:
        return True
    return False


def make_png(size: int) -> bytes:
    rows = []
    for py in range(size):
        row = bytearray([0])
        for px in range(size):
            hit = (
                sum(
                    inside_mic((px + dx) / size, (py + dy) / size)
                    for dx in (0.25, 0.75)
                    for dy in (0.25, 0.75)
                )
                / 4
            )
            row += bytes(round(b + (f - b) * hit) for b, f in zip(BG, FG))
        rows.append(bytes(row))

    def chunk(kind: bytes, data: bytes) -> bytes:
        return (
            struct.pack(">I", len(data))
            + kind
            + data
            + struct.pack(">I", zlib.crc32(kind + data))
        )

    ihdr = struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0)
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", ihdr)
        + chunk(b"IDAT", zlib.compress(b"".join(rows), 9))
        + chunk(b"IEND", b"")
    )


if __name__ == "__main__":
    out = Path(sys.argv[1] if len(sys.argv) > 1 else "static/icons")
    out.mkdir(parents=True, exist_ok=True)
    for s in (180, 192, 512):
        (out / f"icon-{s}.png").write_bytes(make_png(s))
        print(f"wrote {out / f'icon-{s}.png'}")
