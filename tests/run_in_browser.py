"""Run the tests in a browser without opening a window. GitHub does this for every push.

To run it yourself:

    pip install playwright
    playwright install
    python tests/run_in_browser.py webkit

The browser is chromium, firefox or webkit, which is what Safari is built on.
"""

import sys
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright

PROJECT = Path(__file__).resolve().parent.parent
BROWSERS = ["chromium", "firefox", "webkit"]
TIME_LIMIT = 180_000  # milliseconds


class QuietHandler(SimpleHTTPRequestHandler):
    """Serves the project without printing a line for every file."""

    def log_message(self, *args):
        pass


def start_server():
    """Serve the project on any free port, and return its address."""
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(QuietHandler, directory=PROJECT))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return f"http://127.0.0.1:{server.server_port}"


def run_tests(browser_name, address):
    """Return the summary line and the text of each test that failed."""
    with sync_playwright() as playwright:
        browser = getattr(playwright, browser_name).launch()
        page = browser.new_page()
        page.on("pageerror", lambda error: print(f"Error on the page: {error}"))
        page.goto(f"{address}/tests/index.html")
        page.wait_for_function(
            "document.getElementById('summary').textContent.includes('passed')",
            timeout=TIME_LIMIT,
        )
        summary = page.inner_text("#summary")
        failures = page.locator("li.failed").all_inner_texts()
        browser.close()
    return summary, failures


def main():
    browser_name = sys.argv[1] if len(sys.argv) > 1 else "chromium"
    if browser_name not in BROWSERS:
        sys.exit(f"Choose one of: {', '.join(BROWSERS)}")

    summary, failures = run_tests(browser_name, start_server())
    print(f"{browser_name}: {summary}")
    for failure in failures:
        print(f"\nFAILED  {failure}")
    if failures or not summary.startswith("All "):
        sys.exit(1)


if __name__ == "__main__":
    main()
