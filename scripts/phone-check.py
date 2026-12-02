"""Check the built shell at phone width and optionally capture screenshots."""
import argparse
from datetime import datetime, timezone
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--url", default="http://127.0.0.1:4173")
parser.add_argument("--screenshots", type=Path)
args = parser.parse_args()
chrome = Path("/opt/google/chrome/chrome")
origin = urlsplit(args.url).netloc


phone = dict(
    viewport={"width": 390, "height": 844},
    device_scale_factor=2,
    is_mobile=True,
    has_touch=True,
)


def local_network(route):
    if urlsplit(route.request.url).netloc == origin:
        route.continue_()
    else:
        route.abort()


def assert_layout(page):
    sizes = page.evaluate("""() => [document.documentElement, document.body]
        .map(el => ({ scroll: el.scrollWidth, client: el.clientWidth }))""")
    assert all(size["scroll"] <= size["client"] for size in sizes), sizes


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=chrome if chrome.exists() else None)
    base = args.url.rstrip("/")
    for mount in ("/", "/habit-tracker/"):
        with browser.new_context(**phone, service_workers="block") as context:
            context.route("**/*", local_network)
            page = context.new_page()
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.on("console", lambda message: errors.append(message.text) if message.type == "error" else None)
            page.on("response", lambda response: errors.append(response.url) if response.status >= 400 else None)
            root = page.locator("html")
            theme_button = page.get_by_role("button", name="Theme:", exact=False)
            # Fort Wayne local noon Dec 1 and 9 PM Dec 1, respectively.
            day_time = datetime(2026, 12, 1, 17, tzinfo=timezone.utc)
            night_time = datetime(2026, 12, 2, 2, tzinfo=timezone.utc)
            for theme, date in (("day", day_time), ("night", night_time)):
                page.clock.set_fixed_time(date)
                page.goto(base + mount, wait_until="networkidle")
                expect(page.get_by_text("Late-night scroll")).to_be_visible()
                expect(page.locator("time")).to_have_text("Tue, Dec 1")
                expect(root).to_have_attribute("data-theme", theme)
                expect(root).to_have_attribute("data-theme-mode", "auto")
                assert_layout(page)
                if args.screenshots and mount == "/habit-tracker/":
                    args.screenshots.mkdir(parents=True, exist_ok=True)
                    page.screenshot(path=args.screenshots / f"daily-{theme}-390.png", full_page=True)

            for theme in ("day", "night"):
                # Use the opposite daylight condition to prove the manual override takes precedence.
                date = night_time if theme == "day" else day_time
                page.clock.set_fixed_time(date)
                theme_button.click()
                expect(root).to_have_attribute("data-theme-mode", theme)
                expect(root).to_have_attribute("data-theme", theme)
                page.reload(wait_until="networkidle")
                expect(root).to_have_attribute("data-theme-mode", theme)
                expect(root).to_have_attribute("data-theme", theme)
                assert_layout(page)
                if args.screenshots and mount == "/habit-tracker/":
                    page.screenshot(path=args.screenshots / f"daily-forced-{theme}-390.png", full_page=True)

            for tab in ("Month", "New"):
                page.get_by_role("button", name=tab, exact=True).click()
                expect(page.get_by_role("heading", name=tab, exact=True)).to_be_visible()
                assert_layout(page)
            page.get_by_role("button", name="Today", exact=True).click()
            check = page.get_by_role("button", name="Complete Morning walk")
            expect(check).to_have_attribute("aria-pressed", "true")
            check.click()
            expect(check).to_have_attribute("aria-pressed", "false")
            assert not errors, errors

        # A separate phone session lets the production worker install and control the page.
        with TemporaryDirectory() as profile, playwright.chromium.launch_persistent_context(
            profile, **phone, executable_path=chrome if chrome.exists() else None,
        ) as context:
            context.route("**/*", local_network)
            page = context.new_page()
            page.goto(base + mount)
            page.wait_for_function("Boolean(navigator.serviceWorker.controller)")
            devtools = context.new_cdp_session(page)
            installability = devtools.send("Page.getInstallabilityErrors")
            assert not installability["installabilityErrors"], installability
            context.set_offline(True)
            response = page.reload()
            assert response and response.from_service_worker
            expect(page.get_by_text("Late-night scroll")).to_be_visible()
            assert_layout(page)

        print(f"{mount} passed at 390px in auto day/night and both overrides, with offline reload and installability.")
