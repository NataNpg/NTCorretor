import asyncio, subprocess, sys, time, http.server, threading, functools
from playwright.async_api import async_playwright
EXT='/home/claude/ntcorretor'
STUB = """
window.__store = {sync:{serverUrl:'http://127.0.0.1:8010'}, local:{aiKey:'k', aiModel:'m'}};
const mk = (area) => ({ get: async d => Object.assign({}, d, window.__store[area]), set: async o => { Object.assign(window.__store[area], o); } });
window.__perm = [];
window.chrome = { storage: { sync: mk('sync'), local: mk('local'), onChanged:{addListener(){}} },
  permissions: { request: async o => { window.__perm.push(o.origins); return true; } },
  runtime: { sendMessage: async m => window.__send(m), openOptionsPage(){} } };
"""
SEND = """
window.__send = async (msg) => {
  if (msg.type === 'check') { const s = await NT.loadSettings(); const {url, init} = NT.buildLtRequest(s, msg.text);
    const r = await fetch(url, init); return { matches: NT.mergeMatches(NT.parseLtResponse(await r.json(), msg.text), NT.localRules(msg.text)) }; }
  if (msg.type === 'ai') return { text: 'Texto revisado pela IA.' };
};
"""
async def main():
    srv = subprocess.Popen([sys.executable,'mock_lt.py'], cwd=EXT+'/tests-e2e', stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    web = http.server.ThreadingHTTPServer(('127.0.0.1',8012), functools.partial(http.server.SimpleHTTPRequestHandler, directory=EXT))
    threading.Thread(target=web.serve_forever, daemon=True).start(); time.sleep(1)
    res=[]
    def check(n, ok, x=''): res.append(ok); print(('PASS ' if ok else 'FAIL ')+n, x, flush=True)
    async with async_playwright() as p:
        br = await p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--no-sandbox'])
        page = await br.new_page(viewport={'width':420,'height':520}); page.set_default_timeout(6000)
        errs=[]; page.on('pageerror', lambda e: errs.append(str(e)))
        await page.add_init_script(STUB)
        await page.goto('http://127.0.0.1:8012/popup.html')
        await page.add_script_tag(path=EXT+'/lib/lt.js'); await page.add_script_tag(path=EXT+'/lib/rules.js')
        await page.add_script_tag(content=SEND)
        await page.fill('#text', 'Eu fui na casa a nivel de conserteza')
        await page.click('#check'); await page.wait_for_selector('.item')
        n = await page.locator('.item').count(); check('popup: 3 sugestões', n==3, n)
        await page.locator('.item button').nth(0).click()
        check('popup: aplicar uma sugestão', (await page.input_value('#text')).startswith('Eu fui à casa'), await page.input_value('#text'))
        await page.click('#applyAll')
        v = await page.input_value('#text'); check('popup: aplicar tudo', 'com certeza' in v and 'nível' in v, v)
        await page.screenshot(path='shot_popup.png')
        await page.click('#ai'); await page.wait_for_selector('.aibox'); await page.click('text=Usar este texto')
        check('popup: IA usar texto', await page.input_value('#text')=='Texto revisado pela IA.')
        await page.goto('http://127.0.0.1:8012/options.html')
        await page.fill('#aiKey','segredo'); await page.select_option('#aiProvider','openai'); await page.fill('#aiEndpoint','https://api.openai.com/v1'); await page.fill('#aiModel','gpt-x')
        await page.fill('#dict','Natanael\nNTPlay\nNatanael'); await page.select_option('#language','pt-PT')
        await page.click('#save'); await page.wait_for_function("document.getElementById('status').textContent.includes('Salvo')")
        st = await page.evaluate('window.__store'); perm = await page.evaluate('window.__perm')
        check('opções: salva sync e local separados', st['sync']['language']=='pt-PT' and st['local']['aiKey']=='segredo' and 'aiKey' not in st['sync'], st)
        check('opções: dicionário sem repetição', st['local']['dict']==['Natanael','NTPlay'], st['local']['dict'])
        check('opções: pede permissão do servidor e da IA', any('https://api.openai.com/*' in o for o in perm), perm)
        await page.fill('#serverUrl','http://exemplo.com'); await page.click('#save')
        await page.wait_for_function("document.getElementById('status').textContent.includes('inválido')")
        check('opções: recusa servidor http não local', True)
        print('erros de página:', errs)
        await br.close()
    srv.kill(); web.shutdown(); print('RESULT', sum(res), '/', len(res))
asyncio.run(main())
