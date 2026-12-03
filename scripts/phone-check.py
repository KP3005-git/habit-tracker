"""Check the built shell at phone width and optionally capture screenshots."""
import argparse
import json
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


def assert_quote_card(page):
    card = page.locator(".quote-card")
    expect(card).to_be_in_viewport()
    expect(card.locator(".quote-credit")).to_have_text("— James Clear, Atomic Habits")
    assert card.locator(".quote-text").inner_text().strip()
    bounds = card.bounding_box()
    assert 0 <= bounds["x"] and bounds["x"] + bounds["width"] <= 390, bounds
    assert card.evaluate("(card) => card.scrollWidth <= card.clientWidth")


# Fort Wayne local noon and 9 PM on Dec 1.
day_time = datetime(2026, 12, 1, 17, tzinfo=timezone.utc)
night_time = datetime(2026, 12, 2, 2, tzinfo=timezone.utc)


def record_errors(page):
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("console", lambda message: errors.append(message.text) if message.type == "error" else None)
    page.on("response", lambda response: errors.append(response.url) if response.status >= 400 else None)
    return errors


def load_demo(page):
    page.evaluate("""async () => {
        const { seedState } = await import('./src/seed.js');
        const { openStore } = await import('./src/storage.js');
        const store = await openStore();
        const demo = seedState(new Date());
        delete demo.settings.firstRunPending;
        await store.update(() => demo);
    }""")
    page.reload(wait_until="networkidle")


def screenshot(page, name):
    if args.screenshots:
        args.screenshots.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=args.screenshots / f"{name}-390.png", full_page=True)


def check_fresh_start(browser, url, theme, date, capture):
    with browser.new_context(**phone, service_workers="block", reduced_motion="reduce") as context:
        context.route("**/*", local_network)
        page = context.new_page()
        errors = record_errors(page)
        page.clock.set_fixed_time(date)
        page.goto(url, wait_until="networkidle")
        welcome = page.get_by_role("heading", name="Welcome to your garden")
        expect(welcome).to_be_visible()
        expect(page.locator(".quote-card")).to_be_hidden()
        expect(page.get_by_role("navigation", name="Habit Tracker views")).to_be_hidden()
        expect(page.locator("html")).to_have_attribute("data-theme", theme)
        expect(page.locator("html")).to_have_attribute("data-theme-mode", "auto")
        expect(page.get_by_role("textbox", name="Identity line")).to_have_value(
            "I am the type of person who shows up."
        )
        assert_layout(page)
        if capture:
            screenshot(page, f"first-run-{theme}")
        page.get_by_role("button", name="Continue to Today").click()
        expect(welcome).to_be_hidden()
        expect(page.get_by_text("No weeds noted today.")).to_be_visible()
        expect(page.locator("#weed-list .habit-row, #habit-list .habit-row")).to_have_count(0)
        assert_layout(page)
        assert_quote_card(page)
        if capture:
            screenshot(page, f"quotes-empty-today-{theme}")

        page.get_by_role("button", name="Month", exact=True).click()
        expect(page.locator(".quote-card")).to_be_hidden()
        expect(page.locator("#month-title")).to_have_text("December 2026")
        expect(page.locator("#month tbody [data-mark]")).to_have_count(0)
        expect(page.locator(".garden-legend li")).to_have_text(["Health", "Learning", "Mindfulness", "Weeds"])
        assert_layout(page)
        if capture:
            screenshot(page, f"empty-month-{theme}")
        page.get_by_role("button", name="Previous month").click()
        expect(page.locator("#month-title")).to_have_text("November 2026")
        expect(page.locator("#month tbody [data-mark]")).to_have_count(0)
        page.reload()
        expect(page.get_by_role("button", name="Add a habit", exact=True)).to_be_visible()
        expect(welcome).to_be_hidden()
        page.get_by_role("button", name="Add a habit", exact=True).click()
        expect(page.get_by_role("heading", name="New habit")).to_be_visible()
        expect(page.locator(".quote-card")).to_be_hidden()

        export_button = page.get_by_role("button", name="Export JSON")
        status = page.locator("#backup-status")
        if capture and theme == "day":
            export_button.scroll_into_view_if_needed()
            screenshot(page, "backup-day")
        with page.expect_download() as downloaded:
            export_button.click()
        download = downloaded.value
        assert download.suggested_filename == "habit-tracker-2026-12-01.json"
        with download.path().open() as backup_file:
            backup = json.load(backup_file)
        assert backup["schemaVersion"] == 1
        assert backup["habits"] == backup["logs"] == backup["customCategories"] == []

        def import_file(content):
            with page.expect_file_chooser() as chooser:
                page.get_by_role("button", name="Import JSON").click()
            chooser.value.set_files({
                "name": "backup.json", "mimeType": "application/json", "buffer": json.dumps(content).encode(),
            })

        import_file({"schemaVersion": 2})
        expect(status).to_contain_text("Choose a valid")
        backup["settings"]["identityLine"] = "I make time to read."
        backup["habits"] = [{
            "id": "read", "name": "Read one page", "type": "good", "category": "learning",
            "createdOn": "2026-12-01", "archivedOn": None, "schedule": "daily",
        }]
        backup["logs"] = [{
            "id": "completion", "habitId": "read", "date": "2026-12-01",
            "kind": "done", "loggedAt": "2026-12-01T17:00:00.000Z",
        }]
        page.once("dialog", lambda dialog: dialog.dismiss())
        import_file(backup)
        expect(status).to_have_text("Import canceled.")
        expect(page.locator("#setup-identity")).to_have_value("I am the type of person who shows up.")
        page.once("dialog", lambda dialog: dialog.accept())
        import_file(backup)
        expect(status).to_have_text("Backup restored.")
        expect(page.locator("#setup-identity")).to_have_value("I make time to read.")
        page.reload()
        expect(page.locator("#identity-line")).to_have_text("I make time to read.")
        expect(page.get_by_role("button", name="Complete Read one page")).to_have_attribute("aria-pressed", "true")
        assert not errors, errors


def check_first_habit(browser, url):
    with browser.new_context(**phone, service_workers="block") as context:
        context.route("**/*", local_network)
        page = context.new_page()
        errors = record_errors(page)
        page.clock.set_fixed_time(day_time)
        page.goto(url)
        page.locator("#welcome-identity").fill("I make time to read.")
        page.get_by_role("button", name="Add my first habit").click()
        expect(page.locator("#setup-identity")).to_have_value("I make time to read.")
        page.get_by_role("textbox", name="Habit name").fill("Read one page")
        page.get_by_role("radio", name="Learning").check()
        page.get_by_role("button", name="Save habit").click()
        expect(page.get_by_role("button", name="Today", exact=True)).to_have_attribute("aria-current", "page")
        expect(page.locator("#identity-line")).to_have_text("I make time to read.")
        expect(page.locator("#habit-list .habit-row")).to_have_count(1)
        expect(page.get_by_role("button", name="Complete Read one page")).to_be_visible()
        assert_layout(page)
        assert not errors, errors


def check_sync(browser, url, theme, date, capture):
    mock_url = "https://script.google.com/macros/s/EXAMPLE-AKfycb/exec"
    mock_key = "example-shared-key"
    with browser.new_context(**phone, service_workers="block") as context:
        context.route("**/*", local_network)
        offline = False
        requests = []

        def mock_script(route):
            body = route.request.post_data_json
            assert route.request.method == "POST"
            assert route.request.headers["content-type"] == "text/plain;charset=UTF-8"
            assert body["key"] == mock_key
            requests.append(body["action"])
            if offline:
                route.abort("internetdisconnected")
            else:
                route.fulfill(json={
                    "ok": True, "serverTime": date.isoformat(), "records": body["records"],
                    "accepted": len(body["records"]),
                }, headers={"Access-Control-Allow-Origin": "*"})

        context.route(mock_url, mock_script)
        page = context.new_page()
        errors = record_errors(page)
        page.clock.set_fixed_time(date)
        page.goto(url, wait_until="networkidle")
        page.get_by_role("button", name="Continue to Today").click()
        page.get_by_role("button", name="New", exact=True).click()
        expect(page.locator("html")).to_have_attribute("data-theme", theme)
        card = page.get_by_role("region", name="Sync")
        status = card.get_by_role("status")
        url_field = card.get_by_label("Apps Script URL")
        key_field = card.get_by_label("Shared key")
        expect(status).to_have_text("Not connected")
        expect(key_field).to_have_attribute("type", "password")
        card.get_by_role("button", name="Save", exact=True).click()
        expect(card.get_by_text("Enter a Google Apps Script URL", exact=False)).to_be_visible()
        expect(card.get_by_text("Enter a shared key", exact=False)).to_be_visible()
        assert not requests
        url_field.fill(mock_url)
        key_field.fill(mock_key)
        card.get_by_role("button", name="Save", exact=True).click()
        expected_time = "12:00 PM" if theme == "day" else "9:00 PM"
        expect(status).to_have_text(f"Synced at {expected_time}")
        assert requests == ["pull"]
        card.scroll_into_view_if_needed()
        assert_layout(page)
        assert not errors, errors
        if capture and args.screenshots:
            page.screenshot(path=args.screenshots / f"sync-{theme}-390.png")

        offline = True
        card.get_by_role("button", name="Sync now").click()
        expect(status).to_have_text(
            "Offline. Changes are saved on this device and will sync when you are back."
        )
        assert requests == ["pull", "pull"]
        card.scroll_into_view_if_needed()
        assert_layout(page)
        if capture and args.screenshots and theme == "day":
            page.screenshot(path=args.screenshots / "sync-offline-day-390.png")
        # Chromium reports the deliberately aborted network request in the console.
        assert all("net::ERR_INTERNET_DISCONNECTED" in error for error in errors), errors
        card.get_by_role("button", name="Disconnect").click()
        expect(status).to_have_text("Not connected")
        expect(url_field).to_have_value("")
        expect(key_field).to_have_value("")
        assert page.evaluate("localStorage.getItem('habit-tracker-sync')") is None
        page.reload(wait_until="networkidle")
        page.get_by_role("button", name="New", exact=True).click()
        expect(status).to_have_text("Not connected")
        assert requests == ["pull", "pull"]


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=chrome if chrome.exists() else None)
    base = args.url.rstrip("/")
    for mount in ("/", "/habit-tracker/"):
        for theme, date in (("day", day_time), ("night", night_time)):
            check_fresh_start(browser, base + mount, theme, date, mount == "/habit-tracker/")
            check_sync(browser, base + mount, theme, date, mount == "/habit-tracker/")
        check_first_habit(browser, base + mount)
        with browser.new_context(**phone, service_workers="block", reduced_motion="reduce") as context:
            context.route("**/*", local_network)
            page = context.new_page()
            errors = record_errors(page)
            root = page.locator("html")
            month_tab = page.get_by_role("button", name="Month", exact=True)
            today_tab = page.get_by_role("button", name="Today", exact=True)
            new_tab = page.get_by_role("button", name="New", exact=True)
            setup_title = page.locator("#setup-title")
            habit_name = page.get_by_role("textbox", name="Habit name")
            identity = page.get_by_role("textbox", name="Identity line")
            preview = page.locator("#setup-preview")
            save_habit = page.get_by_role("button", name="Save habit")
            month_title = page.locator("#month-title")
            first_day = page.locator('[data-date="2026-12-01"]')
            legend = page.locator(".garden-legend")
            theme_button = page.get_by_role("button", name="Theme:", exact=False)
            for theme, date in (("day", day_time), ("night", night_time)):
                page.clock.set_fixed_time(date)
                page.goto(base + mount, wait_until="networkidle")
                if theme == "day":
                    load_demo(page)
                expect(page.get_by_text("Late-night scroll")).to_be_visible()
                expect(page.get_by_role("button", name="Complete Morning walk")).to_have_count(0)
                expect(page.get_by_text("Health · Sapling · 8-day streak")).to_be_visible()
                expect(page.get_by_text("Learning · Strong tree · 21-day streak")).to_be_visible()
                expect(page.get_by_text("Mindfulness · Wilting sprout · 0-day streak")).to_be_visible()
                expect(page.get_by_text("465 XP")).to_be_visible()
                expect(page.get_by_text("Level 2")).to_be_visible()
                expect(page.locator(".streak strong")).to_have_text("21-daystreak")
                expect(page.locator("time")).to_have_text("Tue, Dec 1")
                expect(root).to_have_attribute("data-theme", theme)
                expect(root).to_have_attribute("data-theme-mode", "auto")
                assert_layout(page)
                assert_quote_card(page)
                if mount == "/habit-tracker/":
                    screenshot(page, f"quotes-today-{theme}")

                month_tab.click()
                expect(month_tab).to_have_attribute("aria-current", "page")
                expect(month_title).to_have_text("December 2026")
                expect(first_day).to_have_attribute("aria-current", "date")
                expect(first_day.locator("[data-mark]")).to_have_count(1)
                expect(first_day.locator('[data-mark="weed"]')).to_be_visible()
                expect(legend.locator("li")).to_have_text(["Health", "Learning", "Mindfulness", "Weeds"])
                assert_layout(page)
                if args.screenshots and mount == "/habit-tracker/":
                    page.screenshot(path=args.screenshots / f"month-{theme}-390.png", full_page=True)

                page.get_by_role("button", name="Previous month").click()
                expect(month_title).to_have_text("November 2026")
                expect(page.locator('#month [aria-current="date"]')).to_have_count(0)
                expect(page.locator('[data-date="2026-11-29"] [data-mark]')).to_have_count(4)
                assert_layout(page)
                if args.screenshots and mount == "/habit-tracker/" and theme == "day":
                    page.screenshot(path=args.screenshots / "month-previous-day-390.png", full_page=True)
                page.get_by_role("button", name="Next month").click()
                expect(month_title).to_have_text("December 2026")
                expect(first_day).to_have_attribute("aria-current", "date")
                new_tab.click()
                expect(new_tab).to_have_attribute("aria-current", "page")
                expect(setup_title).to_have_text("New habit")
                expect(habit_name).to_have_value("")
                expect(page.get_by_role("radio", name="Good habit")).to_be_checked()
                expect(page.locator("#setup-categories :checked")).to_have_count(0)
                expect(page.locator("#category-options").get_by_role("radio")).to_have_count(3)
                for category in ("Health", "Learning", "Mindfulness"):
                    expect(page.get_by_role("radio", name=category)).to_be_visible()
                expect(page.get_by_role("radio", name="Fitness")).to_have_count(0)
                expect(page.get_by_role("button", name="New category")).to_be_visible()
                expect(identity).to_have_value("I am the type of person who shows up.")
                habit_name.fill("Write a sentence")
                page.get_by_role("radio", name="Learning").check()
                expect(preview).to_contain_text("Write a sentence")
                expect(preview).to_contain_text("Learning")
                expect(preview).to_contain_text("+15 XP")
                expect(save_habit).to_be_in_viewport()
                assert_layout(page)
                if args.screenshots and mount == "/habit-tracker/":
                    page.screenshot(path=args.screenshots / f"setup-{theme}-390.png", full_page=True)
                assert not errors, errors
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

            check = page.get_by_role("button", name="Complete Drink water")
            expect(check).to_have_attribute("aria-pressed", "false")
            check.click()
            expect(check).to_have_attribute("aria-pressed", "true")
            expect(page.get_by_text("480 XP")).to_be_visible()
            month_tab.click()
            expect(first_day.locator('[data-mark="health"]')).to_be_visible()
            today_tab.click()
            check.click()
            expect(check).to_have_attribute("aria-pressed", "false")
            month_tab.click()
            expect(first_day.locator('[data-mark="health"]')).to_have_count(0)
            today_tab.click()
            page.reload(wait_until="networkidle")
            expect(check).to_have_attribute("aria-pressed", "false")
            expect(page.get_by_text("465 XP")).to_be_visible()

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
            expect(page.get_by_text("480 XP")).to_be_visible()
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

            new_tab.click()
            identity.fill("I make time to learn.")
            page.get_by_role("button", name="Save identity").click()
            expect(page.locator("#identity-status")).to_have_text("Identity saved.")
            month_tab.click()
            expect(page.locator("#month-identity")).to_have_text("I make time to learn.")
            today_tab.click()
            expect(page.locator("#identity-line")).to_have_text("I make time to learn.")

            new_tab.click()
            expect(habit_name).to_have_value("")
            page.get_by_role("radio", name="Learning").check()
            habit_name.fill("   ")
            save_habit.click()
            expect(setup_title).to_have_text("New habit")
            assert not habit_name.evaluate("(field) => field.validity.valid")
            habit_name.fill("  Write a sentence  ")
            identity.fill("I practice every day.")
            save_habit.click()
            edit_new = page.get_by_role("button", name="Edit Write a sentence", exact=True)
            expect(edit_new).to_be_visible()
            expect(page.locator("#identity-line")).to_have_text("I practice every day.")
            page.reload(wait_until="networkidle")
            expect(edit_new).to_be_visible()
            expect(page.locator("#identity-line")).to_have_text("I practice every day.")
            month_tab.click()
            expect(page.locator("#month-identity")).to_have_text("I practice every day.")
            second_day = page.locator('[data-date="2026-12-02"]')
            expect(second_day.locator("[data-mark]")).to_have_count(0)
            today_tab.click()
            page.get_by_role("button", name="Complete Write a sentence").click()
            month_tab.click()
            expect(second_day.locator('[data-mark="learning"]')).to_be_visible()
            today_tab.click()

            edit_new.click()
            expect(setup_title).to_have_text("Edit habit")
            expect(habit_name).to_have_value("Write a sentence")
            expect(page.get_by_role("radio", name="Learning")).to_be_checked()
            if args.screenshots and mount == "/habit-tracker/":
                page.screenshot(path=args.screenshots / "setup-edit-390.png", full_page=True)
            page.get_by_role("radio", name="Bad habit").check()
            expect(page.locator("#setup-categories")).to_be_hidden()
            expect(preview).to_contain_text("Weed")
            expect(preview.get_by_text("+15 XP")).to_have_count(0)
            habit_name.fill("Late reading")
            save_habit.click()
            edit_weed = page.locator("#weed-list").get_by_role("button", name="Edit Late reading")
            expect(edit_weed).to_be_visible()
            edit_weed.click()
            expect(setup_title).to_have_text("Edit habit")
            page.get_by_role("button", name="Archive habit").click()
            expect(today_tab).to_have_attribute("aria-current", "page")
            expect(edit_weed).to_have_count(0)
            page.reload(wait_until="networkidle")
            expect(edit_weed).to_have_count(0)
            month_tab.click()
            expect(second_day.locator('[data-mark="learning"]')).to_be_visible()

            new_tab.click()
            expect(habit_name).to_have_value("")
            expect(page.get_by_role("button", name="Archive habit")).to_be_hidden()
            page.get_by_role("radio", name="Bad habit").check()
            habit_name.fill("Skip lunch")
            save_habit.click()
            expect(page.locator("#weed-list").get_by_role("button", name="Note Skip lunch")).to_be_visible()
            new_tab.click()
            habit_name.fill("Sketch for two minutes")
            page.get_by_role("button", name="New category").click()
            category_dialog = page.get_by_role("dialog")
            category_name = category_dialog.get_by_role("textbox", name="Category name")
            save_category = category_dialog.get_by_role("button", name="Save category")
            category_status = category_dialog.get_by_role("status")
            category_name.fill("  fItNeSs  ")
            save_category.click()
            expect(category_status).to_have_text("Fitness lives in King Maker.")
            category_name.fill("Creative work")
            category_dialog.get_by_role("radio", name="Blue").check()
            save_category.click()
            creative = page.get_by_role("radio", name="Creative work")
            expect(creative).to_be_checked()
            expect(habit_name).to_have_value("Sketch for two minutes")
            expect(preview).to_contain_text("Creative work")
            creative_id = creative.input_value()
            assert_layout(page)
            if args.screenshots and mount == "/habit-tracker/":
                page.screenshot(path=args.screenshots / "setup-custom-night-390.png", full_page=True)
            save_habit.click()
            sketch = page.get_by_role("button", name="Complete Sketch for two minutes")
            expect(sketch).to_be_visible()
            page.reload(wait_until="networkidle")
            sketch.click()
            month_tab.click()
            expect(legend.get_by_text("Creative work")).to_be_visible()
            custom_mark = second_day.locator(f'[data-mark="{creative_id}"]')
            expect(custom_mark).to_be_visible()
            expect(custom_mark).to_have_css("color", "rgb(49, 95, 168)")
            expect(custom_mark.locator("use")).to_have_attribute("href", "#garden-sprout")
            assert_layout(page)

            new_tab.click()
            creative.check()
            page.get_by_role("button", name="Edit category").click()
            category_name.fill("  gYm  ")
            save_category.click()
            expect(category_status).to_have_text("Fitness lives in King Maker.")
            category_name.fill("Art")
            save_category.click()
            art = page.get_by_role("radio", name="Art")
            expect(art).to_be_checked()
            month_tab.click()
            expect(legend.get_by_text("Art", exact=True)).to_be_visible()
            new_tab.click()
            art.check()
            page.get_by_role("button", name="Edit category").click()
            category_dialog.get_by_role("button", name="Archive category").click()
            expect(art).to_have_count(0)
            page.reload(wait_until="networkidle")
            expect(page.get_by_text("Art · Seed · 1-day streak")).to_be_visible()
            page.get_by_role("button", name="Edit Sketch for two minutes").click()
            expect(page.locator("#retained-category")).to_have_text("Current category: Art")
            expect(art).to_have_count(0)
            save_habit.click()
            expect(sketch).to_be_visible()
            month_tab.click()
            expect(legend.get_by_text("Art", exact=True)).to_be_visible()
            expect(custom_mark).to_be_visible()
            page.get_by_role("button", name="Previous month").click()
            expect(legend.get_by_text("Art", exact=True)).to_have_count(0)
            assert not errors, errors

        # A separate phone session lets the production worker install and control the page.
        with TemporaryDirectory() as profile, playwright.chromium.launch_persistent_context(
            profile, **phone, executable_path=chrome if chrome.exists() else None,
        ) as context:
            context.route("**/*", local_network)
            page = context.new_page()
            page.clock.set_fixed_time(day_time)
            page.goto(base + mount)
            load_demo(page)
            page.wait_for_function("Boolean(navigator.serviceWorker.controller)")
            devtools = context.new_cdp_session(page)
            installability = devtools.send("Page.getInstallabilityErrors")
            assert not installability["installabilityErrors"], installability
            context.set_offline(True)
            response = page.reload()
            assert response and response.from_service_worker
            assert_quote_card(page)
            expect(page.get_by_text("Late-night scroll")).to_be_visible()
            note = page.get_by_role("button", name="Note Late-night scroll", exact=True)
            note.click()
            expect(page.get_by_text("Noted · 2 times")).to_be_visible()
            page.reload()
            expect(page.get_by_text("Noted · 2 times")).to_be_visible()
            page.get_by_role("button", name="Month", exact=True).click()
            expect(page.locator('.garden-day[aria-current="date"] [data-mark="weed"]')).to_be_visible()
            assert_layout(page)

        print(f"{mount} passed at 390px in auto day/night and both overrides, with first-run, empty views, Today quotes, JSON backup, mocked sync, custom category creation, rename and archive, offline reload, and installability.")

    with browser.new_context(**phone, service_workers="block") as context:
        context.route("**/*", local_network)
        context.add_init_script("Object.defineProperty(window, 'indexedDB', { value: undefined })")
        page = context.new_page()
        page.clock.set_fixed_time(day_time)
        page.goto(base + "/habit-tracker/")
        expect(page.get_by_role("heading", name="Welcome to your garden")).to_be_visible()
        load_demo(page)
        page.get_by_role("button", name="Complete Drink water").click()
        expect(page.get_by_text("Health · Sapling · 9-day streak")).to_be_visible()
        page.reload()
        expect(page.get_by_text("Health · Sapling · 9-day streak")).to_be_visible()
        expect(page.get_by_text("480 XP")).to_be_visible()
    print("localStorage fallback persists a completion across reload.")
