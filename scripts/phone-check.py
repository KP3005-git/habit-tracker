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
            month_tab = page.get_by_role("button", name="Month", exact=True)
            today_tab = page.get_by_role("button", name="Today", exact=True)
            month_title = page.locator("#month-title")
            first_day = page.locator('[data-date="2026-12-01"]')
            legend = page.locator(".garden-legend")
            theme_button = page.get_by_role("button", name="Theme:", exact=False)
            # Fort Wayne local noon Dec 1 and 9 PM Dec 1, respectively.
            day_time = datetime(2026, 12, 1, 17, tzinfo=timezone.utc)
            night_time = datetime(2026, 12, 2, 2, tzinfo=timezone.utc)
            for theme, date in (("day", day_time), ("night", night_time)):
                page.clock.set_fixed_time(date)
                page.goto(base + mount, wait_until="networkidle")
                expect(page.get_by_text("Late-night scroll")).to_be_visible()
                expect(page.get_by_text("Fitness · Young tree · 14-day streak")).to_be_visible()
                expect(page.get_by_text("Health · Sapling · 8-day streak")).to_be_visible()
                expect(page.get_by_text("Learning · Strong tree · 21-day streak")).to_be_visible()
                expect(page.get_by_text("Mindfulness · Wilting sprout · 0-day streak")).to_be_visible()
                expect(page.get_by_text("675 XP")).to_be_visible()
                expect(page.get_by_text("Level 3")).to_be_visible()
                expect(page.locator(".streak strong")).to_have_text("22-daystreak")
                expect(page.locator("time")).to_have_text("Tue, Dec 1")
                expect(root).to_have_attribute("data-theme", theme)
                expect(root).to_have_attribute("data-theme-mode", "auto")
                assert_layout(page)
                if args.screenshots and mount == "/habit-tracker/":
                    args.screenshots.mkdir(parents=True, exist_ok=True)
                    page.screenshot(path=args.screenshots / f"daily-phase2-{theme}-390.png", full_page=True)

                month_tab.click()
                expect(month_tab).to_have_attribute("aria-current", "page")
                expect(month_title).to_have_text("December 2026")
                expect(first_day).to_have_attribute("aria-current", "date")
                expect(first_day.locator('[data-mark="fitness"]')).to_be_visible()
                expect(first_day.locator('[data-mark="weed"]')).to_be_visible()
                expect(legend.get_by_text("Weeds")).to_be_visible()
                assert_layout(page)
                if args.screenshots and mount == "/habit-tracker/":
                    page.screenshot(path=args.screenshots / f"month-{theme}-390.png", full_page=True)

                page.get_by_role("button", name="Previous month").click()
                expect(month_title).to_have_text("November 2026")
                expect(page.locator('#month [aria-current="date"]')).to_have_count(0)
                expect(page.locator('[data-date="2026-11-29"] [data-mark]')).to_have_count(5)
                assert_layout(page)
                if args.screenshots and mount == "/habit-tracker/" and theme == "day":
                    page.screenshot(path=args.screenshots / "month-previous-day-390.png", full_page=True)
                page.get_by_role("button", name="Next month").click()
                expect(month_title).to_have_text("December 2026")
                expect(first_day).to_have_attribute("aria-current", "date")
                today_tab.click()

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

            page.get_by_role("button", name="New", exact=True).click()
            expect(page.get_by_role("heading", name="New", exact=True)).to_be_visible()
            assert_layout(page)
            today_tab.click()
            check = page.get_by_role("button", name="Complete Morning walk")
            expect(check).to_have_attribute("aria-pressed", "true")
            check.click()
            expect(check).to_have_attribute("aria-pressed", "false")
            expect(page.get_by_text("660 XP")).to_be_visible()
            month_tab.click()
            expect(first_day.locator('[data-mark="fitness"]')).to_have_count(0)
            today_tab.click()
            page.reload(wait_until="networkidle")
            expect(check).to_have_attribute("aria-pressed", "false")
            expect(page.get_by_text("660 XP")).to_be_visible()

            breath = page.get_by_role("button", name="Complete Five-min breath")
            breath.click()
            expect(breath).to_have_attribute("aria-pressed", "true")
            expect(page.get_by_text("Mindfulness · Seed · 1-day streak")).to_be_visible()
            expect(page.locator(".show-xp .xp-burst")).to_be_visible()
            assert_layout(page)
            if args.screenshots and mount == "/habit-tracker/":
                page.screenshot(path=args.screenshots / "daily-phase2-night-logged-390.png", full_page=True)

            month_tab.click()
            expect(first_day.locator('[data-mark="mindfulness"]')).to_be_visible()
            today_tab.click()
            page.get_by_role("button", name="Note Late-night scroll", exact=True).click()
            expect(page.get_by_text("Noted · 2 times")).to_be_visible()
            page.reload(wait_until="networkidle")
            expect(breath).to_have_attribute("aria-pressed", "true")
            expect(page.get_by_text("675 XP")).to_be_visible()
            expect(page.get_by_text("Noted · 2 times")).to_be_visible()
            assert_layout(page)
            if args.screenshots and mount == "/habit-tracker/":
                page.screenshot(path=args.screenshots / "daily-phase2-night-weed-390.png", full_page=True)

            page.get_by_role("button", name="Undo last Late-night scroll note").click()
            expect(page.get_by_text("Noted · 1 time", exact=True)).to_be_visible()
            page.clock.set_fixed_time(datetime(2026, 12, 2, 5, tzinfo=timezone.utc))
            page.reload(wait_until="networkidle")
            expect(page.locator("time")).to_have_text("Wed, Dec 2")
            expect(breath).to_have_attribute("aria-pressed", "false")
            expect(page.get_by_text("Noted · 0 times")).to_be_visible()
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
            note = page.get_by_role("button", name="Note Late-night scroll", exact=True)
            note.click()
            expect(page.get_by_text("Noted · 2 times")).to_be_visible()
            page.reload()
            expect(page.get_by_text("Noted · 2 times")).to_be_visible()
            page.get_by_role("button", name="Month", exact=True).click()
            expect(page.locator('.garden-day[aria-current="date"] [data-mark="weed"]')).to_be_visible()
            assert_layout(page)

        print(f"{mount} passed at 390px in auto day/night and both overrides, with offline reload and installability.")

    with browser.new_context(**phone, service_workers="block") as context:
        context.route("**/*", local_network)
        context.add_init_script("Object.defineProperty(window, 'indexedDB', { value: undefined })")
        page = context.new_page()
        page.clock.set_fixed_time(day_time)
        page.goto(base + "/habit-tracker/")
        page.get_by_role("button", name="Complete Drink water").click()
        expect(page.get_by_text("Health · Sapling · 9-day streak")).to_be_visible()
        page.reload()
        expect(page.get_by_text("Health · Sapling · 9-day streak")).to_be_visible()
        expect(page.get_by_text("690 XP")).to_be_visible()
    print("localStorage fallback persists a completion across reload.")
