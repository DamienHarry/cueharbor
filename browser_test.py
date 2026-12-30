"""Optional offline Playwright test for the source app or a bundled HTML copy."""
from pathlib import Path
import json
import os
import subprocess
from playwright.sync_api import expect, sync_playwright


ROOT = Path(__file__).resolve().parent
URL = 'https://cueharbor.test/'


def cli(*flags):
    r = subprocess.run(['node', 'cueharbor.cjs', '--role', 'Mara', '--lead-ms', '500',
                        '--tail-ms', '700', *flags, 'examples/last-ferry.vtt'],
                       capture_output=True, cwd=ROOT, check=True, timeout=15)
    return r.stdout


def demo(browser, engine, lang, scheme, width):
    single = os.getenv("CUEHARBOR_HTML")
    assets = {URL: ('text/html', Path(single) if single else ROOT / 'index.html')}
    if not single:
        for name in ['cueharbor.js', 'app.js', 'style.css']:
            typ = 'text/css' if name.endswith('.css') else 'text/javascript'
            assets[URL + name] = (typ, ROOT / name)
    errors = []
    def serve(route):
        if route.request.url not in assets:
            errors.append('Unexpected request')
            return route.abort()
        typ, path = assets[route.request.url]
        return route.fulfill(body=path.read_bytes(), content_type=typ + ';charset=utf-8')

    ctx = browser.new_context(locale='zh-CN' if lang == 'en' else 'en-US',
                              offline=engine == 'chromium', color_scheme=scheme,
                              viewport={'width': width, 'height': 885})
    ctx.route('**/*', serve)
    p = ctx.new_page()
    p.on('pageerror', lambda e: errors.append(str(e)))
    p.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    p.set_default_timeout(8000)
    get, click = p.locator, p.click

    def download(id_):
        with p.expect_download() as event:
            click('#' + id_)
        return event.value.path().read_bytes()

    def widths():
        for w in (320, 375, 428, 680, 806, 975, 1160, width):
            p.set_viewport_size({'width': w, 'height': 885})
            assert p.evaluate('document.documentElement.scrollWidth') == w, w

    def submit(name, data):
        get('#file').set_input_files({'name': name, 'mimeType': 'text/plain', 'buffer': data})
        click('#import button[type=submit]')

    p.goto(URL + '#padding-' + lang)
    expect(get('html')).to_have_attribute('lang', 'en' if lang == 'en' else 'zh-CN')
    expect(get('#role')).to_have_value('Mara')
    expect(get('#extra')).to_contain_text('1.400')
    expect(get('#inside')).to_contain_text('0.200')
    expect(get('#together')).to_have_text('1')
    if width < 806:
        expect(get('#import')).to_be_hidden()
        click('#jump')
        expect(get('#clip-title')).to_be_focused()
        click('#toggle-import')
    expect(get('#import')).to_be_visible()
    widths()
    src = download('export')
    assert b'Theo' in src and b'Only the first' not in src
    assert download('cuts') == cli('--format', 'cuts')
    assert download('retimed') == cli('--format', 'retimed')
    audit = download('audit')
    assert audit == cli('--format', 'audit') and b'Mara' not in audit
    assert json.loads(audit)['trimmedMs'] == 4700
    get('#avoid').check()
    click('#lang')
    expect(get('#avoid')).to_be_checked()
    expect(get('#role')).to_have_value('Mara')
    expect(get('#extra')).to_contain_text('0.000')
    expect(get('#inside')).to_contain_text('0.200')
    expect(get('#cutsInfo')).to_contain_text('4.700')
    assert download('export') == src
    assert download('audit') == audit
    assert download('cuts') == cli('--format', 'cuts', '--avoid-other-cues')
    assert download('retimed') == cli('--format', 'retimed', '--avoid-other-cues')
    click('#seeCuts summary')
    expect(get('#newPreview')).to_contain_text('00:00:01,500')
    widths()
    get('#tail').fill('60001')
    for id_ in ('cuts', 'retimed', 'audit'):
        expect(get('#' + id_)).to_be_disabled()
    expect(get('#newPreview')).to_have_text('')
    assert download('export') == src

    click('#sample')
    get('#role').select_option('生')
    get('#lead').fill('300')
    get('#tail').fill('200')
    assert download('cuts') == b'in_ms,out_ms\n200,3200\n'
    assert '【旦】听风' in download('retimed').decode()
    submit('bad.vtt', b'\xff')
    expect(get('#status')).to_have_class('error')
    expect(get('#preview')).to_contain_text('【生】应一声')
    get('#encoding').select_option('gb18030')
    cue = '1\n00:00:00,100 --> 00:00:01,000\n【甲】甲方 OFFLINE_ONLY <i>literal</i>\n'
    submit('take.srt', cue.encode('gb18030'))
    expect(get('#status')).to_contain_text('GB18030')
    expect(get('#preview')).to_contain_text('【甲】甲方')
    expect(get('#preview i')).to_have_count(0)
    assert download('export').decode() == cue
    assert b'OFFLINE_ONLY' not in download('audit')
    assert b'OFFLINE_ONLY' not in download('cuts')
    click('#lang')
    expect(get('#preview')).to_contain_text('OFFLINE_ONLY')
    assert not p.evaluate('localStorage.length || sessionStorage.length')
    assert 'OFFLINE_ONLY' not in p.url
    # A late file promise cannot undo a clear or replace a newer sample.
    p.evaluate("""() => {
        window.resumeRead = null;
        const read = File.prototype.arrayBuffer;
        File.prototype.arrayBuffer = function () {
          return new Promise(resolve => window.resumeRead = () => resolve(read.call(this)));
        };
    }""")
    for selector in ('#clear', '#sample'):
        submit('late.srt', cue.encode('gb18030'))
        expect(get('#retimed')).to_be_disabled()
        click(selector)
        p.evaluate('resumeRead()')
        if selector == '#clear':
            expect(get('#file')).to_have_value('')
            expect(get('#audit')).to_be_disabled()
            expect(get('#trimmed')).to_have_attribute('d', '')
            expect(get('#cutsPreview')).to_have_text('')
            get('#encoding').select_option('gb18030')
        else:
            expect(get('#preview')).to_contain_text('【生】应一声')
        assert 'OFFLINE_ONLY' not in get('body').text_content()
    assert not errors, errors
    print(engine, lang, 'OK · clips, two SRT clocks, encoding, layout, cancel and clear', flush=True)
    ctx.close()


if __name__ == '__main__':
    engine = os.getenv('TEST_ENGINE', 'chromium')
    with sync_playwright() as pw:
        b = getattr(pw, engine).launch(executable_path=os.getenv(engine.upper() + '_PATH') or None)
        for args in [('en', 'light', 1220), ('zh', 'dark', 370)]:
            demo(b, engine, *args)
        b.close()
