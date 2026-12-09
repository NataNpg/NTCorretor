# NTCorretor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Extensão Chrome/Brave/Edge que corrige português em campos de texto com o LanguageTool e, só por clique, melhora o texto com uma IA usando a chave do usuário.

**Architecture:** Lógica pura (montar pedidos, interpretar respostas, aplicar correções) em `lib/*.js`, testada com `node --test`. Os arquivos de `lib/` são scripts clássicos que se exportam em `globalThis.NT` e, no Node, em `module.exports`. `background.js` (service worker) faz todas as chamadas de rede. `content.js` desenha selo e painel dentro de um Shadow DOM. Popup e opções são páginas simples.

**Tech Stack:** JavaScript puro, Manifest V3, `chrome.*` API, LanguageTool HTTP API, `node --test` (só para testes de quem desenvolve).

**Spec:** `/home/claude/ntcorretor/DESIGN.md`

## Global Constraints

- Nome do produto: NTCorretor (manifest `name`, títulos, textos de interface).
- Manifest V3, API `chrome.*`; funciona em Chrome, Brave e Edge.
- Sem etapa de build; o usuário instala com "Carregar sem compactação".
- Idioma padrão `pt-BR`; opções `pt-PT` e `auto`.
- Pausa de 1200 ms após parar de digitar antes de consultar; no máximo uma consulta ao servidor a cada 3000 ms.
- Máximo de 20000 caracteres verificados por consulta (só os primeiros).
- Chave de IA só em `chrome.storage.local`; texto só vai à IA após clique em "Melhorar com IA".
- Sem chave de IA, tudo exceto o botão de IA funciona.
- Provedores de IA: Anthropic e compatível com OpenAI (endereço, modelo e chave informados pelo usuário).
- Servidor do LanguageTool configurável; padrão `https://api.languagetool.org`.
- Campos `type=password` nunca são lidos.

## Review Focus

- Texto com emoji ou acentos compostos: os offsets do LanguageTool (UTF-16) continuam batendo ao aplicar a correção.
- Servidor responde 429 (limite): o selo mostra aviso claro e a extensão volta a tentar sozinha depois, sem travar a página.
- Usuário edita o texto entre a consulta e o clique em "Aplicar": a correção é descartada se o trecho mudou.
- Servidor próprio ou endereço de IA sem permissão do navegador: a tela de opções pede a permissão ao salvar e avisa se for negada.
- Resposta da IA vem com aspas, explicação ou bloco de código: o texto aplicado é só o texto revisado.

---

### Task 1: Esqueleto, manifest, ícones e configurações

**Files:**
- Create: `manifest.json`, `lib/settings.js`, `icons/icon{16,32,48,128}.png`, `tests/settings.test.js`, `package.json` (só `{"scripts":{"test":"node --test tests/"}}`)

**Interfaces:**
- Produces: `NT.DEFAULTS: { enabled: true, language: 'pt-BR', serverUrl: 'https://api.languagetool.org', autoCheck: true, aiProvider: 'anthropic', aiEndpoint: '', aiModel: '', aiKey: '' }`; `NT.loadSettings(): Promise<Settings>` (mescla `chrome.storage.sync` com `chrome.storage.local` para `aiKey`, `aiEndpoint`, `aiModel`, `aiProvider`); `NT.hasAi(s: Settings): boolean` (chave e modelo preenchidos).

- [ ] **Step 1: Escrever `tests/settings.test.js`**: `hasAi` é false com chave vazia, false com modelo vazio, true com ambos; `DEFAULTS.language === 'pt-BR'`.
- [ ] **Step 2: Rodar `npm test`** — falha (módulo inexistente).
- [ ] **Step 3: Criar `lib/settings.js`** com o contrato acima, export dual (`globalThis.NT` e `module.exports`).
- [ ] **Step 4: Rodar `npm test`** — passa.
- [ ] **Step 5: Criar `manifest.json`**: MV3, `name: "NTCorretor"`, `permissions: ["storage"]`, `host_permissions: ["https://api.languagetool.org/*"]`, `optional_host_permissions: ["https://*/*","http://localhost/*","http://127.0.0.1/*"]`, service worker `background.js`, content script `<all_urls>` carregando `lib/settings.js`, `lib/text.js`, `content.js`, `action.default_popup: popup.html`, `options_ui.open_in_tab: true`, ícones.
- [ ] **Step 6: Gerar ícones** com Pillow (quadrado arredondado verde com um "check" branco) em 16, 32, 48 e 128 px.
- [ ] **Step 7: Commit** `git init` e `feat: esqueleto NTCorretor`.

### Task 2: Cliente do LanguageTool

**Files:**
- Create: `lib/lt.js`, `tests/lt.test.js`

**Interfaces:**
- Consumes: `NT.DEFAULTS`.
- Produces: `NT.buildLtRequest(s: Settings, text: string): { url: string, init: RequestInit }` (POST `application/x-www-form-urlencoded` para `<serverUrl sem barra final>/v2/check`, corpo com `text` cortado em 20000, `language`, `enabledOnly=false`; para `auto` envia `language=auto` e `preferredVariants=pt-BR,pt-PT`); `NT.parseLtResponse(json: object, text: string): Match[]` onde `Match = { offset, length, original, message, replacements: string[] (até 5), ruleId, issueType }`; `NT.ltErrorMessage(status: number): string` (429 → "Limite do servidor gratuito atingido. Tente em um minuto.").

- [ ] **Step 1: Testes**: texto de 25000 caracteres gera corpo com 20000; `auto` inclui `preferredVariants`; `parseLtResponse` com um match cujo `original` é `text.substr(offset,length)`; texto com emoji antes do erro mantém `original` correto; `ltErrorMessage(429)` contém "Limite".
- [ ] **Step 2: Rodar** — falha.
- [ ] **Step 3: Implementar** as três funções em `lib/lt.js`.
- [ ] **Step 4: Rodar** — passa.
- [ ] **Step 5: Commit** `feat: cliente LanguageTool`.

### Task 3: Operações sobre o texto (aplicar, deslocar, filtrar)

**Files:**
- Create: `lib/text.js`, `tests/text.test.js`

**Interfaces:**
- Consumes: tipo `Match` da Task 2.
- Produces: `NT.canApply(currentText: string, m: Match): boolean` (o trecho atual em `offset` ainda é igual a `m.original`); `NT.shiftMatches(matches: Match[], applied: Match, replacement: string): Match[]` (remove o aplicado e os que se sobrepõem, soma o delta aos que vêm depois); `NT.applyAllText(text: string, matches: Match[]): string` (primeira sugestão de cada match, de trás para frente, pulando os sem sugestão); `NT.filterMatches(matches: Match[], dictionary: string[], ignored: Set<string>): Match[]` (remove os ignorados e os de `issueType === 'misspelling'` cuja palavra está no dicionário, sem diferenciar maiúsculas).

- [ ] **Step 1: Testes** com estas asserções: `canApply` é false se o texto mudou; `shiftMatches` desloca por delta positivo e negativo e remove sobrepostos; `applyAllText('conserteza a nivel', [...])` devolve `'com certeza em nível'` (use dois matches) e ignora match sem replacements; texto com emoji antes do erro é aplicado no lugar certo; `filterMatches` respeita dicionário e ignorados.
- [ ] **Step 2: Rodar** — falha.
- [ ] **Step 3: Implementar** as quatro funções.
- [ ] **Step 4: Rodar** — passa.
- [ ] **Step 5: Commit** `feat: operações de texto`.

### Task 4: Cliente de IA (Anthropic e compatível com OpenAI)

**Files:**
- Create: `lib/ai.js`, `tests/ai.test.js`

**Interfaces:**
- Consumes: `Settings` da Task 1.
- Produces: `NT.buildAiRequest(s: Settings, text: string): { url: string, init: RequestInit }` (Anthropic: POST `https://api.anthropic.com/v1/messages` com cabeçalhos `x-api-key`, `anthropic-version: 2023-06-01`, `anthropic-dangerous-direct-browser-access: true`; compatível: POST `<aiEndpoint>/chat/completions` com `Authorization: Bearer`; prompt de sistema em português mandando devolver só o texto revisado, mantendo sentido e tom, sem explicações); `NT.parseAiResponse(provider: string, json: object): string` (extrai o texto, remove cerca de código e aspas externas, `trim`); `NT.aiHosts(s: Settings): string[]` (origens que precisam de permissão).

- [ ] **Step 1: Testes**: cabeçalhos do Anthropic presentes; URL do compatível termina em `/chat/completions` mesmo com barra final no endereço; `parseAiResponse` limpa resposta com ```` ``` ````, com aspas e com espaços; devolve string vazia se faltar o campo esperado.
- [ ] **Step 2: Rodar** — falha.
- [ ] **Step 3: Implementar** as três funções.
- [ ] **Step 4: Rodar** — passa.
- [ ] **Step 5: Commit** `feat: cliente de IA`.

### Task 5: Service worker

**Files:**
- Create: `background.js`

**Interfaces:**
- Consumes: `NT.loadSettings`, `NT.buildLtRequest`, `NT.parseLtResponse`, `NT.ltErrorMessage`, `NT.buildAiRequest`, `NT.parseAiResponse` (use `importScripts('lib/settings.js','lib/lt.js','lib/ai.js')`).
- Produces: mensagens `{type:'check', text}` → `{matches: Match[]} | {error: string}` e `{type:'ai', text}` → `{text: string} | {error: string}`.

- [ ] **Step 1: Implementar** `check` com cache em memória por `language|text` (máx. 50 entradas) e fila que espaça chamadas ao servidor em pelo menos 3000 ms.
- [ ] **Step 2: Implementar** `ai`: sem chave ou modelo responde `{error:'Configure a chave de IA nas opções.'}`; erro HTTP vira mensagem com o status.
- [ ] **Step 3: Verificar** carregando a extensão sem compactação e abrindo o console do service worker: sem erros de carregamento. Chamar `chrome.runtime.sendMessage({type:'check', text:'Eu fui na casa a nivel de conserteza'})` no console da página de opções e conferir `matches` não vazio (exige acesso à internet).
- [ ] **Step 4: Commit** `feat: service worker`.

### Task 6: Selo e painel nas páginas

**Files:**
- Create: `content.js`

**Interfaces:**
- Consumes: `NT.loadSettings`, `NT.canApply`, `NT.shiftMatches`, `NT.applyAllText`, `NT.filterMatches`, `NT.hasAi`; mensagens da Task 5.
- Produces: comportamento descrito abaixo (sem API para outras tarefas).

- [ ] **Step 1: Detectar campo editável** (`textarea`, `input[type=text|search]`, `contenteditable`; ignora `password`, editores `.CodeMirror`, `.monaco-editor`, `.ace_editor`) e anexar um host com Shadow DOM à página; `mousedown` no selo e no painel chama `preventDefault` para o campo não perder o foco. **Posição do selo (pedido do usuário, como no WhatsApp Web):** círculo verde de 24 px com ícone de robô, dentro do campo, colado na borda direita (margem de 8 px), centralizado na vertical quando o campo tem altura menor que 60 px e no canto inferior direito quando tem várias linhas. Antes de fixar, usar `document.elementFromPoint` no centro do selo; se houver outro elemento clicável do site embaixo (enviar, microfone), deslocar 30 px para a esquerda, no máximo 4 vezes. Reposicionar em rolagem, redimensionamento e quando o campo cresce.
- [ ] **Step 2: Consultar** 1200 ms após o último `input`; ignora texto com menos de 3 caracteres; descarta respostas atrasadas (contador de requisição). O selo tem uma bolinha de status no canto superior direito: laranja ao consultar, verde sem erros, vermelha com um número quando há erros, cinza com a mensagem de erro no título quando a consulta falha.
- [ ] **Step 3: Painel** com lista de sugestões (trecho com o erro destacado, mensagem, até 3 substituições, "Ignorar", "Adicionar ao dicionário" para ortografia), "Corrigir tudo" e "Melhorar com IA" (desabilitado com dica se `!NT.hasAi`). Montar DOM com `textContent`, nunca `innerHTML`.
- [ ] **Step 4: Aplicar** em `textarea`/`input` com `setSelectionRange` + `document.execCommand('insertText')`, com plano B por `setRangeText` e evento `input`. Em `contenteditable`, percorrer nós de texto (inserindo `\n` em `BR` e fronteiras de bloco) para mapear offsets e usar `Range` + `execCommand('insertText')`. Sempre checar `NT.canApply` antes.
- [ ] **Step 5: "Melhorar com IA"** envia `{type:'ai'}` só no clique e mostra o texto revisado no painel com "Usar este texto" (substitui o conteúdo do campo) e "Descartar".
- [ ] **Step 6: Verificar manualmente** em uma página com `textarea`, em um `contenteditable` simples e no Gmail (campo de composição): digitar `Eu fui na casa a nivel de conserteza`, ver o selo mudar, aplicar uma sugestão, usar "Corrigir tudo".
- [ ] **Step 7: Commit** `feat: selo e painel`.

### Task 7: Popup

**Files:**
- Create: `popup.html`, `popup.js`

**Interfaces:**
- Consumes: mensagens `check` e `ai` da Task 5; `NT.applyAllText`.
- Produces: tela com caixa de texto, botão "Corrigir" (mostra sugestões; "Aplicar tudo" escreve o texto corrigido na caixa), "Melhorar com IA", "Copiar" e atalho para as opções; seletor de idioma e liga/desliga da extensão no topo.

- [ ] **Step 1: Implementar** `popup.html`/`popup.js` conforme acima, com textos em português e título "NTCorretor".
- [ ] **Step 2: Verificar** colando `Eu fui na casa a nivel de conserteza` e conferindo o texto após "Aplicar tudo" e "Copiar".
- [ ] **Step 3: Commit** `feat: popup`.

### Task 8: Página de opções

**Files:**
- Create: `options.html`, `options.js`

**Interfaces:**
- Consumes: `NT.DEFAULTS`, `NT.aiHosts`.
- Produces: grava idioma, `serverUrl`, `autoCheck`, `enabled` em `chrome.storage.sync`; provedor, endereço, modelo e chave de IA em `chrome.storage.local`; dicionário (uma palavra por linha) em `chrome.storage.local.dict`.

- [ ] **Step 1: Implementar** a página com aviso de privacidade (o texto vai ao servidor do LanguageTool; a IA só recebe texto ao clicar) e aviso de que a chave fica visível a quem usar o perfil do navegador.
- [ ] **Step 2: Ao salvar**, chamar `chrome.permissions.request({origins})` para o servidor próprio e para `NT.aiHosts(settings)` quando não forem os já permitidos; se negada, mostrar mensagem e não salvar o endereço.
- [ ] **Step 3: Verificar** trocando idioma para `pt-PT`, salvando e vendo a mudança no popup; salvar servidor `http://localhost:8010` e conferir que o navegador pede permissão.
- [ ] **Step 4: Commit** `feat: opções`.

### Task 9: Empacotar e validar nos três navegadores

**Files:**
- Create: `README.md` (instalação em português para não programador, com passo a passo e capturas descritas em texto), `ntcorretor.zip` (fora do git)

- [ ] **Step 1: Rodar `npm test` e `node --check` em todos os `.js`**; validar `manifest.json` com `node -e "JSON.parse(require('fs').readFileSync('manifest.json'))"`.
- [ ] **Step 2: Testar** no Chrome, no Brave e no Edge: instalar sem compactação, repetir a verificação da Task 6, Passo 6. No Brave, conferir que os Brave Shields não bloqueiam a chamada ao LanguageTool.
- [ ] **Step 3: Gerar `ntcorretor.zip`** com tudo, exceto `tests/`, `docs/`, `package.json` e `.git`.
- [ ] **Step 4: Commit** `docs: README e pacote`.
