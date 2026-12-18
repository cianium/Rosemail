"""Exercise the local Rosemail flow without dispatching a native SMS request."""
import shutil
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def visit(browser, url, width, height, device):
    mobile = device != 'desktop'
    apple = device == 'iPhone'
    page = browser.new_page(
        viewport={'width': width, 'height': height}, has_touch=mobile,
        user_agent=f'Mozilla/5.0 ({device})', reduced_motion='reduce',
    )
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.route('https://**', lambda route: route.abort())
    page.goto(url)
    # Suppress external navigation after the app's original click listener.
    page.evaluate("""document.addEventListener('click', e => {
        if (e.target.closest('a[href^="sms:"]')) e.preventDefault();
    })""")

    def activate(selector):
        button = page.locator(selector)
        if mobile:
            button.tap()
        else:
            button.click()

    def stage(name):
        expect(page.locator('body')).to_have_attribute('data-stage', name)
        expect(page.locator('.stage:not([inert])')).to_have_count(1)
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')

    stage('cover')
    expect(page.locator('button:visible')).to_have_count(1)
    activate('#openEnvelope')
    stage('letter')
    expect(page.locator('#letterTitle')).to_have_text('درود عزیزم،')
    paragraphs = page.evaluate('ROSES_CONTENT.letterParagraphs')
    expect(page.locator('#letterBody p')).to_have_text(paragraphs)
    card = page.locator('#letterCard')
    assert card.evaluate('el => el.scrollWidth <= el.clientWidth && el.scrollTop === 0')
    card.evaluate('el => el.scrollTop = el.scrollHeight')
    expect(card.locator('p').last).to_be_in_viewport()
    activate('#letterBack')
    activate('#openEnvelope')
    stage('letter')
    assert card.evaluate('el => el.scrollTop === 0')
    activate('#letterNext')
    stage('invite')
    expect(page.locator('#dateDisplay')).to_have_text('۲۹ آذر')
    expect(page.locator('#timeDisplay')).to_have_text('ساعت ۴ بعد از ظهر')
    assert page.locator('#calendarStage').count() == 0
    yes = page.locator('#acceptBtn')
    no = page.locator('#declineBtn')
    prompt = page.locator('#inviteReply')
    original = prompt.inner_text()
    responses = page.evaluate('ROSES_CONTENT.replies')
    assert len(set(responses)) >= 7

    for index in range(len(responses) + 1):
        last = no.bounding_box()
        if index == 0:
            no.press('Enter')
        elif index == 1:
            no.press('Space')
        else:
            activate('#declineBtn')
        stage('invite')
        expect(prompt).to_have_text(responses[index % len(responses)])
        no.evaluate("el => Promise.all(el.getAnimations().map(a => a.finished))")
        current = no.bounding_box()
        assert current != last
        assert no.evaluate("""button => {
          const b = button.getBoundingClientRect();
          const r = button.parentElement.getBoundingClientRect();
          const a = document.querySelector('#acceptBtn').getBoundingClientRect();
          return b.left >= r.left && b.right <= r.right && b.top >= r.top &&
            b.bottom <= r.bottom && (b.right <= a.left || b.top >= a.bottom);
        }""")

    activate('#inviteBack')
    stage('letter')
    activate('#letterNext')
    expect(prompt).to_have_text(original)
    href = yes.get_attribute('href')
    address, body = href.split('&body=' if apple else '?body=')
    assert address == 'sms:' + page.evaluate('ROSES_CONTENT.smsRecipient')
    message = unquote(body)
    assert message.startswith('آره عشقم، ۲۹ آذر ساعت ۴ بعد از ظهر می‌بینمت')
    assert message.endswith('پیشی کوچولو 🌸💖😍😻😻')
    activate('#acceptBtn')
    stage('final')
    expect(page.locator('#retryBtn')).to_have_attribute('href', href)
    expect(page.locator('#smsDraft')).to_have_text(message)
    page.evaluate("Object.defineProperty(navigator, 'clipboard', {value: undefined})")
    activate('#copyBtn')
    assert page.evaluate('getSelection().toString()') == message
    activate('#finalBack')
    stage('invite')
    activate('#acceptBtn')
    stage('final')
    activate('#restartBtn')
    stage('cover')
    assert not errors, errors
    page.close()
    print(f'{device} {width}x{height} passed')


handler = partial(Handler, directory=str(ROOT))
with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server, sync_playwright() as pw:
    threading.Thread(target=server.serve_forever, daemon=True).start()
    url = f'http://127.0.0.1:{server.server_port}/'
    chromium = pw.chromium.launch(executable_path=shutil.which('chromium'))
    for case in [(320, 568, 'Android'), (390, 844, 'iPhone'),
                 (844, 390, 'Android'), (1280, 800, 'desktop')]:
        visit(chromium, url, *case)
    chromium.close()
    server.shutdown()
