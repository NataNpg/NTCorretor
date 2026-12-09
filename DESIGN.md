# NTCorretor — desenho

## Intenção
Extensão para Chrome, Brave e Edge que corrige português em qualquer site, parecida com a correção gramatical do QuillBot. Gratuita por padrão. O usuário pode colocar uma chave de IA para pedir uma revisão extra quando quiser. O usuário não é desenvolvedor: precisa instalar sem ferramentas de programação.

## Objetivos
- Corrigir ortografia, concordância, crase e pontuação em campos de texto (textarea, input de texto, contenteditable) enquanto a pessoa digita.
- Funcionar sem nenhuma chave.
- Selo redondo verde (ícone de robô com bolinha de status) dentro do campo, na borda direita, ao lado dos botões do site, como no WhatsApp Web.
- Botão "Melhorar com IA" no painel, que só envia texto quando clicado.
- Funcionar em Chrome, Brave e Edge (Manifest V3, API `chrome.*`).
- Popup para colar um texto e corrigir fora de uma página.

## Não-objetivos
- Parafrasear em massa, resumir ou traduzir como produto próprio (a IA sob demanda cobre só "melhorar o texto").
- Publicar nas lojas de extensões nesta versão.
- Sublinhar erros dentro do campo (só selo e painel).
- Corrigir editores de código ou editores que desenham texto num canvas (Google Docs).

## Anti-objetivos (seria fracasso mesmo funcionando)
- Enviar texto para a IA sem o clique do usuário.
- Exigir chave de IA para o básico funcionar.
- Exigir instalar Node, npm ou qualquer ferramenta.

## Restrições
- Motor gratuito: LanguageTool (servidor público, idioma pt-BR ou pt-PT). O servidor tem limite de consultas e de tamanho, e o texto vai para um servidor de terceiros. Isso fica avisado na página de opções.
- A chave de IA fica só em `chrome.storage.local` do navegador. Quem usar o perfil do navegador consegue vê-la.
- Sem etapa de build: arquivos JS simples, instalada com "Carregar sem compactação".

## Abordagens consideradas
- **A. Gratuito por padrão, IA sob demanda (escolhida pelo usuário).** Menor custo e menor exposição de privacidade.
- B. IA automática como segunda passada. Custo imprevisível, todo texto vai para a IA. Descartada.
- C. Só IA. Não é gratuito. Descartada.

## Decisões
Do usuário: correção gratuita; opção A; chave de IA opcional.
Minhas (o usuário pode mudar):
- Provedores de IA: Anthropic e qualquer serviço compatível com OpenAI (OpenAI, OpenRouter e semelhantes). O usuário informa o endereço, o modelo e a chave.
- Idioma padrão pt-BR; pt-PT e detecção automática nas opções.
- Servidor do LanguageTool configurável (para quem hospedar o próprio).
- Dicionário pessoal guardado no navegador.
- Pausa de cerca de 1,2 s após parar de digitar antes de consultar, e no máximo uma consulta a cada 3 s, para respeitar o limite do servidor gratuito.
- Texto acima de 20.000 caracteres: só os primeiros 20.000 são verificados.

## Partes
1. `manifest.json` (MV3), ícones.
2. `background.js`: chama o LanguageTool e a IA (evita bloqueio por CORS), cache e espaçamento entre consultas.
3. `content.js`: selo no canto do campo (✓ ou número de erros), painel com sugestões, "Aplicar", "Corrigir tudo", "Ignorar", "Adicionar ao dicionário", "Melhorar com IA".
4. `popup.html/js`: colar texto, ver sugestões, copiar o texto corrigido.
5. `options.html/js`: idioma, servidor, chave e modelo de IA, dicionário, aviso de privacidade.

## Fica por conta de quem constrói
Aparência exata, textos das mensagens de erro, tratamento de campos de sites específicos (Gmail, WhatsApp Web), prompt da IA (deve devolver só o texto revisado, mantendo o sentido).

## Como saber que está pronto
Instalar a pasta no Chrome, Brave e Edge; digitar um erro numa caixa de texto; ver o selo mudar; aplicar a sugestão; sem chave tudo funciona; com chave, o botão de IA devolve o texto revisado e nada é enviado antes do clique.
