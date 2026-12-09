import asyncio, subprocess, sys, time, http.server, threading, functools
from playwright.async_api import async_playwright
EXT='/home/claude/ntcorretor'
STUB = open(EXT+'/tests-e2e/run.py').read().split('STUB = """')[1].split('"""')[0]
SEND = open(EXT+'/tests-e2e/run.py').read().split('SEND = """')[1].split('"""')[0]
TEXT = 'Eu fui na casa a nivel de conserteza'
async def run(mode):
    srv = subprocess.Popen([sys.executable,'mock_lt.py'], cwd=EXT+'/tests-e2e', stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    web = http.server.ThreadingHTTPServer(('127.0.0.1',8013), functools.partial(http.server.SimpleHTTPRequestHandler, directory=EXT+'/tests-e2e/lexical'))
    threading.Thread(target=web.serve_forever, daemon=True).start(); time.sleep(1)
    async with async_playwright() as p:
        br = await p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--no-sandbox'])
        page = await br.new_page(viewport={'width':900,'height':400}); page.set_default_timeout(8000)
        errs=[]; page.on('console', lambda m: errs.append(m.text) if 'LEXICAL' in m.text else None)
        await page.add_init_script(STUB)
        await page.goto('http://127.0.0.1:8013/page.html')
        for f in ['lib/settings.js','lib/lt.js','lib/text.js','lib/rules.js','lib/ai.js']:
            await page.add_script_tag(path=f'{EXT}/{f}')
        await page.add_script_tag(content=SEND)
        await page.add_script_tag(path=f'{EXT}/content.js')
        await page.click('#ed'); await page.keyboard.type(TEXT, delay=5)
        await page.wait_for_timeout(2500)
        print('antes :', repr(await page.inner_text('#ed')))
        await page.locator('.badge').click(); await page.wait_for_timeout(300)
        if mode=='one':
            await page.locator('.item button.primary').first.click()
        else:
            await page.get_by_role('button', name='Corrigir tudo', exact=True).click()
        await page.wait_for_timeout(1500)
        print('depois:', repr(await page.inner_text('#ed')))
        print('estado:', await page.evaluate("JSON.stringify(window.__editor.getEditorState().toJSON().root.children.map(c=>c.children.map(t=>t.text||t.type)))"))
        print('erros lexical:', errs[:3])
        out = await page.inner_text('#ed')
        await br.close()
    srv.kill(); web.shutdown()
    return out


async def main():
    ok = True
    for mode, want in (('one','Eu fui à casa a nivel de conserteza'),('all','Eu fui à casa a nível de com certeza')):
        got = await run(mode)
        good = got == want
        ok = ok and good
        print(('PASS ' if good else 'FAIL ')+'lexical '+mode, repr(got), flush=True)
        time.sleep(1)
    print('RESULT', 'ok' if ok else 'falhou')
asyncio.run(main())
