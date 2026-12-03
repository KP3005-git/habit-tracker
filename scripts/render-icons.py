"""Verify the home-screen PNGs, or regenerate them with --render using Chrome."""
import argparse
from base64 import b64decode, b64encode
from pathlib import Path
import xml.etree.ElementTree as ET

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "assets"
CHROME = Path("/opt/google/chrome/chrome")
ICONS = {
    "icon-180.png": 180,
    "icon-192.png": 192,
    "icon-512.png": 512,
    "icon-maskable-512.png": 512,
}
SVG = "http://www.w3.org/2000/svg"
ET.register_namespace("", SVG)


def square_badge(size, maskable, plant_only=False):
    badge = ET.parse(ASSETS / "sprout.svg").getroot()
    badge.set("width", str(size))
    badge.set("height", str(size))
    circle = badge.find(f"{{{SVG}}}circle")
    highlight, *plant = badge.findall(f"{{{SVG}}}path")
    badge.remove(circle)
    if plant_only:
        badge.remove(highlight)
    else:
        badge.insert(1, ET.Element(f"{{{SVG}}}rect", {
            "width": "64", "height": "64", "fill": circle.attrib["fill"],
        }))
    # The previous any icons included a margin around the 64-unit badge.
    scale = .85 if maskable else .92
    group = ET.SubElement(badge, f"{{{SVG}}}g", {
        "transform": f"translate(32 32) scale({scale}) translate(-32 -32)",
    })
    for path in plant if plant_only else [highlight, *plant]:
        badge.remove(path)
        group.append(path)
    return ET.tostring(badge)


def rasterize(page, source, mime, check):
    return page.evaluate("""async ({ url, check }) => {
        const image = new Image();
        image.src = url;
        await image.decode();
        const canvas = document.createElement('canvas');
        const size = canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        const context = canvas.getContext('2d');
        context.drawImage(image, 0, 0);
        if (check === 'render') return canvas.toDataURL('image/png').split(',')[1];

        const { data } = context.getImageData(0, 0, size, canvas.height);
        if (check === 'safe-zone') {
            // Android can use a circle of radius 40% of the icon width.
            for (let i = 3; i < data.length; i += 4) {
                const pixel = (i - 3) / 4;
                const x = pixel % size + .5 - size / 2;
                const y = Math.floor(pixel / size) + .5 - size / 2;
                if (data[i] && Math.hypot(x, y) > .4 * size) return false;
            }
            return true;
        }

        const corners = [0, size - 1, size * (canvas.height - 1), data.length / 4 - 1];
        return {
            size: [size, canvas.height],
            opaque: data.every((channel, i) => i % 4 !== 3 || channel === 255),
            corners: corners.map(pixel => Array.from(data.slice(pixel * 4, pixel * 4 + 3))),
        };
    }""", {"url": f"data:{mime};base64,{b64encode(source).decode()}", "check": check})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--render", action="store_true")
    args = parser.parse_args()
    assert {path.name for path in ASSETS.glob("icon-*.png")} == set(ICONS)
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=CHROME if CHROME.exists() else None)
        page = browser.new_page()
        for name, size in ICONS.items():
            path = ASSETS / name
            maskable = name == "icon-maskable-512.png"
            if args.render:
                encoded = rasterize(page, square_badge(size, maskable), "image/svg+xml", "render")
                path.write_bytes(b64decode(encoded))

            info = rasterize(page, path.read_bytes(), "image/png", "verify")
            assert info["size"] == [size, size], (name, info["size"])
            assert info["opaque"], f"{name} contains transparent pixels"
            # Corner colors should fall within the greens of the badge.
            for red, green, blue in info["corners"]:
                assert (
                    15 <= red <= 120 and 90 <= green <= 185 and 32 <= blue <= 110
                    and green - max(red, blue) >= 35
                ), (name, (red, green, blue))

        assert rasterize(page, square_badge(512, True, plant_only=True),
                         "image/svg+xml", "safe-zone"), "Maskable plant exceeds its safe zone"
        print("All four icons have the expected sizes, opaque green corners and backgrounds, "
              "and the maskable plant fits the safe zone.")


if __name__ == "__main__":
    main()
