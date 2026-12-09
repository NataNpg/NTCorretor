# NTCorretor

Corretor de português gratuito para Chrome, Brave e Edge. Aparece como um selo verde (robô) dentro das caixas de texto dos sites e mostra sugestões de ortografia, concordância, crase e pontuação. Com uma chave de IA opcional, o botão "Corrigir tudo com IA" faz a revisão completa (vírgula, ponto, ! e ?, concordância, palavras trocadas) quando você pedir, mostrando cada mudança como sugestão.

## Como instalar (sem programar)

1. Descompacte o arquivo `ntcorretor.zip` numa pasta que você não vá apagar (por exemplo, `Documentos\NTCorretor`).
2. Abra o navegador e digite na barra de endereço:
   - Chrome: `chrome://extensions`
   - Brave: `brave://extensions`
   - Edge: `edge://extensions`
3. Ligue o **Modo do desenvolvedor** (canto da tela).
4. Clique em **Carregar sem compactação** (no Edge: **Carregar descompactada**) e escolha a pasta `NTCorretor`.
5. Fixe o ícone da extensão na barra, se quiser.

Para atualizar no futuro, substitua os arquivos da pasta e clique no botão de recarregar da extensão.

## Como usar

- Clique numa caixa de texto e escreva. Depois de uns segundos, o selo mostra uma bolinha: laranja (verificando), verde (sem erros), vermelha com número (erros) ou cinza (falha).
- Clique no selo para ver as sugestões. Escolha uma correção, "Ignorar", "Dicionário" ou "Corrigir tudo". `Esc` fecha o painel.
- O ícone da extensão abre uma caixa para colar um texto qualquer e corrigi-lo.

## O que ele corrige

- Pelo LanguageTool: ortografia, concordância, crase, pontuação e, no modo "Revisão rigorosa" (ligado por padrão), estilo e clareza.
- Pelas regras próprias do NTCorretor: pergunta sem "?" (ex.: "Posso ajudar em algo mais"), espaço antes ou faltando depois da pontuação, espaços duplos e palavra repetida.
- Para reescrever frases com mais fluidez, use "Corrigir tudo com IA" (precisa da sua chave).

## Opções (clique com o botão direito no ícone → Opções)

- Idioma (pt-BR, pt-PT ou automático) e servidor do LanguageTool.
- IA opcional: Anthropic ou serviço compatível com OpenAI. Informe modelo e chave.
- Dicionário pessoal.

## Privacidade

- O texto que você digita vai ao servidor do LanguageTool (`api.languagetool.org`) ou ao servidor que você configurar.
- A IA só recebe texto quando você clica em "Corrigir tudo com IA".
- A chave de IA fica só neste navegador; quem usar o seu perfil do navegador consegue vê-la.
- Campos de senha e campos com nomes como senha, cpf, cartão, token ou código nunca são lidos.

## Limites conhecidos

- O servidor gratuito limita consultas por minuto; a extensão espera 3 segundos entre consultas. Só os primeiros 20.000 caracteres são verificados.
- Editores que desenham o texto num canvas (Google Docs) e editores de código não são suportados.
- Em sites com editores próprios, aplicar uma correção pode falhar.
- O Brave pode bloquear a chamada ao servidor com os Shields; se o selo ficar cinza, desligue os Shields no site.
