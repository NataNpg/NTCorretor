import asyncio, subprocess, sys, time, http.server, threading, functools
from playwright.async_api import async_playwright
EXT='/home/claude/ntcorretor'
STUB = """
window.chrome = { storage: {
  sync: { get: async d => Object.assign({}, d, {serverUrl:'http://127.0.0.1:8010'}) },
  local: { get: async d => Object.assign({}, d, {aiKey:'k', aiModel:'m'}), set: async () => {} },
  onChanged: { addListener(){} } },
  runtime: { sendMessage: async m => window.__send(m) } };
"""
SEND = """
window.__send = async (msg) => {
  if (msg.type === 'check') {
    const s = await NT.loadSettings();
    const {url, init} = NT.buildLtRequest(s, msg.text);
    const r = await fetch(url, init);
    return { matches: NT.mergeMatches(NT.parseLtResponse(await r.json(), msg.text), NT.localRules(msg.text)) };
  }
  if (msg.type === 'ai') return { text: msg.text.replace('fui', 'foi') + '.' };
};
"""
SH = "document.getElementById('ntcorretor-host').shadowRoot"
async def main():
    srv = subprocess.Popen([sys.executable,'mock_lt.py'])
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory='/home/claude/ntcorretor/tests-e2e')
    web = http.server.ThreadingHTTPServer(('127.0.0.1',8011), handler)
    threading.Thread(target=web.serve_forever, daemon=True).start()
    time.sleep(1)
    results=[]
    def check(name, ok, extra=''):
        results.append((name, ok)); print(('PASS ' if ok else 'FAIL ')+name, extra, flush=True)
    async with async_playwright() as p:
        br = await p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True, args=['--no-sandbox'])
        page = await br.new_page(viewport={'width':900,'height':700}); page.set_default_timeout(6000)
        msgs=[]; page.on('console', lambda m: msgs.append(m.text)); page.on('pageerror', lambda e: msgs.append('PAGEERROR '+str(e)))
        await page.add_init_script(STUB)
        await page.goto('http://127.0.0.1:8011/page.html')
        for f in ['lib/settings.js','lib/lt.js','lib/text.js','lib/rules.js','lib/ai.js']:
            await page.add_script_tag(path=f'{EXT}/{f}')
        await page.add_script_tag(content=SEND)
        await page.add_script_tag(path=f'{EXT}/content.js')
        await page.wait_for_timeout(300)
        dot = f"{SH}.querySelector('.dot').className"
        await page.click('#ta'); await page.keyboard.type('Eu fui na casa a nivel de conserteza', delay=5)
        await page.wait_for_timeout(2500)
        d = await page.evaluate(dot); check('textarea: bolinha vermelha com erros', d=='dot errors', d)
        await page.screenshot(path='shot_badge.png')
        await page.locator('.badge').click()
        await page.wait_for_timeout(300)
        items = await page.evaluate(f"{SH}.querySelectorAll('.item').length")
        check('painel lista 3 sugestões', items==3, items)
        await page.screenshot(path='shot_panel.png')
        await page.get_by_role('button', name='Corrigir tudo', exact=True).click()
        await page.wait_for_timeout(600)
        v = await page.input_value('#ta')
        check('Corrigir tudo no textarea', v=='Eu fui à casa a nível de com certeza', repr(v))
        # IA: cada mudança vira uma sugestão
        await page.get_by_role('button', name='Corrigir tudo com IA').click()
        await page.wait_for_timeout(600)
        its = await page.evaluate(f"[...{SH}.querySelectorAll('.item .row .primary')].map(b=>b.textContent)")
        check('IA mostra 2 sugestões (foi e ponto final)', its==['foi','certeza.'], its)
        check('IA não altera o campo sozinha', 'Eu fui' in await page.input_value('#ta'))
        await page.get_by_role('button', name='foi', exact=True).click()
        await page.wait_for_timeout(2500)
        v = await page.input_value('#ta')
        left = await page.evaluate(f"[...{SH}.querySelectorAll('.item .row .primary')].map(b=>b.textContent)")
        check('aplicar uma sugestão da IA mantém as outras', v.startswith('Eu foi') and left==['certeza.'], repr((v,left)))
        await page.get_by_role('button', name='certeza.', exact=True).click()
        await page.wait_for_timeout(600)
        check('aplicar todas reproduz o texto da IA', await page.input_value('#ta')=='Eu foi à casa a nível de com certeza.', await page.input_value('#ta'))
        await page.keyboard.press('Escape')
        # input com microfone
        await page.click('#inp'); await page.keyboard.type('conserteza total', delay=5)
        await page.wait_for_timeout(2500)
        pos = await page.evaluate(f"(()=>{{const b={SH}.querySelector('.badge').getBoundingClientRect();const m=document.getElementById('mic').getBoundingClientRect();return [b.right<=m.left+1 || b.left>=m.right-1, Math.round(b.left), Math.round(m.left), getComputedStyle({SH}.querySelector('.badge')).display]}})()")
        check('input: selo não cobre o botão do microfone', pos[0] and pos[3]=='flex', pos)
        await page.screenshot(path='shot_input.png')
        await page.keyboard.press('Escape')
        # contenteditable
        await page.click('#ce'); await page.keyboard.type('Isso é a nivel mundial', delay=5)
        await page.wait_for_timeout(2500)
        await page.locator('.badge').click()
        await page.wait_for_timeout(300)
        await page.locator('.item button.primary').first.click()
        await page.wait_for_timeout(500)
        t = await page.inner_text('#ce'); check('contenteditable: aplicar sugestão', 'nível' in t and 'nivel' not in t, repr(t))
        await page.screenshot(path='shot_ce.png')
        await page.keyboard.press('Escape')
        # senha ignorada
        await page.evaluate("document.body.insertAdjacentHTML('beforeend','<input id=pw type=password>')")
        await page.click('#pw'); await page.keyboard.type('conserteza', delay=5); await page.wait_for_timeout(2000)
        disp = await page.evaluate(f"getComputedStyle({SH}.querySelector('.badge')).display")
        check('campo de senha: selo escondido', disp=='none', disp)
        # clique sintético da página não dispara a IA
        await page.click('#ta'); await page.fill('#ta','Eu fui na casa'); await page.wait_for_timeout(2500)
        await page.locator('.badge').click(); await page.wait_for_timeout(300)
        await page.evaluate(f"[...{SH}.querySelectorAll('button')].find(b=>b.textContent.includes('Corrigir tudo com IA')).click()")
        await page.wait_for_timeout(500)
        has = await page.evaluate(f"!!{SH}.querySelector('.aibox') || {SH}.textContent.includes('revisando')")
        check('clique sintético da página não dispara a IA', not has)
        await page.keyboard.press('Escape')
        # campo com nome suspeito é ignorado
        await page.evaluate("document.body.insertAdjacentHTML('beforeend','<input id=cp name=cpf type=text>')")
        await page.click('#cp'); await page.keyboard.type('conserteza', delay=5); await page.wait_for_timeout(2000)
        disp = await page.evaluate(f"getComputedStyle({SH}.querySelector('.badge')).display")
        check('campo com nome cpf: selo escondido', disp=='none', disp)
        # pergunta sem "?" (pedido do usuário)
        await page.click('#inp'); await page.keyboard.press('Control+A'); await page.keyboard.type('Posso ajudar em algo mais', delay=5)
        await page.wait_for_timeout(2500)
        d = await page.evaluate(dot); check('pergunta sem ?: selo mostra erro', d=='dot errors', d)
        await page.locator('.badge').click(); await page.wait_for_timeout(300)
        await page.locator('.item button.primary').first.click(); await page.wait_for_timeout(500)
        check('pergunta sem ?: aplica o ?', await page.input_value('#inp')=='Posso ajudar em algo mais?', await page.input_value('#inp'))
        await page.keyboard.press('Escape')
        print('erros de console:', [m for m in msgs if 'PAGEERROR' in m or 'rror' in m][:5])
        await br.close()
    srv.kill(); web.shutdown()
    print('RESULT', sum(1 for _,o in results if o), '/', len(results))
asyncio.run(main())
