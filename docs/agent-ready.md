# La Bella Pizza para busca e agentes

O domínio responde com os cabeçalhos `platform: hostinger`, `panel: hpanel` e `Server: hcdn`. O repositório tem remoto GitHub e configuração Apache/LiteSpeed em `.htaccess`. O endereço do repositório não é a origem de publicação. A comparação dos dados normalizados de `js/pizzaJson.js` local e publicado encontrou 75 itens iguais.

| Item | Estado local |
| --- | --- |
| 1. Content-Signal | `search=yes, ai-input=yes, ai-train=no`. Autoriza indexação e consulta para respostas em tempo real e declara que o conteúdo não pode ser usado para treinamento. Depende da adoção pelo rastreador. |
| 2. Identidade | O esquema usa os perfis Instagram e Facebook da home publicada, a ficha do Google Maps da Rua Bingen, 2076 e dois diretórios que conferem por endereço e telefone. |
| 3. Schema | Restaurant e FAQPage preservados. Endereço, coordenadas, horários, faixa de preço, área atendida, delivery e sua oferta, páginas Sobre e Contato e 75 MenuItems com preços por opção. Promoções da terça têm condição explícita. Rodízio não identificado nas fontes. |
| 4. Páginas | Sobre e Contato no menu e rodapé. Termos e Privacidade no rodapé, com conteúdo factual e `noindex`. As seções e animações existentes da home continuam. |
| 5. llms.txt | Resumo com endereço, horário, atendimento, páginas HTML e versões Markdown. O endereço anterior `/llm.txt` continua disponível. |
| 6. Markdown | A Hostinger tem suporte a `.htaccess`. Na home e em cinco rotas, pedidos explícitos de Markdown passam por `page-representation.php`, que compara os pesos `q` de HTML e Markdown. O Apache local confirmou HTML quando preferido e Markdown quando aceito e preferido ou empatado. Os seis arquivos `.md` também têm URL direta. |
| 7. Link | O Apache local retornou o cabeçalho HTTP `Link` com `/llms.txt` e a variante Markdown da rota, além de `Vary: Accept`. As páginas também informam as variantes no HTML. |
| 8. WebMCP | Três ferramentas registradas na home e no cardápio usando `document.modelContext` com fallback para `navigator.modelContext`. Sem API, a página segue normalmente e não busca os JSON da integração. |
| 9. MCP remoto | Rota de compatibilidade `/.well-known/mcp/server-card.json` baseada na SEP-1649, catálogo atual `/.well-known/ai-catalog.json` conforme a SEP-2127 e Server Card em `/mcp/server-card`. O endpoint `POST /mcp` usa PHP e MCP Streamable HTTP 2025-11-25. As três ferramentas são de leitura. Iniciar pedido devolve links com instruções, sem enviar mensagem ou alterar a sacola. |

## Fontes

- [Site público e dados de atendimento](https://pizzarialabellapetropolis.com.br/)
- [Catálogo publicado](https://pizzarialabellapetropolis.com.br/js/pizzaJson.js)
- [Ficha do Maps](https://www.google.com/maps?cid=13699438979146855499), [Bendito Guia](https://www.benditoguia.com.br/empresa/pizzaria-la-bella-bingen-petropolis-rj) e [Restaurant Guru](https://restaurantguru.com.br/Pizzaria-La-Bella-Petropolis)
- [Content Signals](https://developers.cloudflare.com/bots/additional-configurations/managed-robots-txt/) e [suporte a .htaccess na Hostinger](https://www.hostinger.com/support/1583307-how-to-create-an-htaccess-file-at-hostinger/)
- [Atualizações do WebMCP no Chrome](https://developer.chrome.com/docs/ai/webmcp/updates), [SEP-1649](https://github.com/modelcontextprotocol/modelcontextprotocol/issues/1649) e [descoberta da extensão Server Card](https://github.com/modelcontextprotocol/experimental-ext-server-card/blob/main/docs/discovery.md)

## Validação e liberação

- Rode `node scripts/build-menu-seo.cjs --check` e `node --test tests/*.test.cjs`. Para testar HTTP, defina `TEST_AGENT_ORIGIN` com a origem da prévia Apache/PHP antes de rodar os testes. Sem a variável, somente o teste de integração HTTP é pulado.
- Antes de liberar, confirmar com Enzo a redação de Termos e Privacidade e os dados jurídicos aplicáveis. Os rascunhos locais anteriores, com razão social, CNPJ em formalização e e-mail sem confirmação, estão preservados em `work/rascunhos-juridicos-anteriores/`. As versões novas usam o WhatsApp publicado. A versão local só inicializa Google Analytics após novo aceite, na home e no linkbio. A revalidação em produção depende da publicação autorizada.
- No deploy autorizado, incluir `.htaccess` e as rotas novas de `.well-known`, preservando arquivos preexistentes nessa pasta, e habilitar PHP com `iconv`, incluindo `page-representation.php` no pacote publicado. Excluir `work/`, `scripts/`, `tests/` e `docs/` do pacote público.
- Validar em HTTPS na Hostinger os códigos HTTP, `Content-Type`, `Link`, `Vary`, CORS do catálogo e cards de descoberta, o POST de inicialização e consulta em `/mcp` e possíveis diferenças de cache na hCDN. Validar WebMCP nativo em navegador compatível. A prévia local confirmou a API por simulação e a abertura das páginas sem a API.

## Correções após o QA

- Home e cardápio ganharam destinos para as âncoras de promoção, Sobre, pedido e catálogo. Os banners da home apontam diretamente para a promoção no cardápio com o destino de rolagem. Sobre no cardápio abre a página institucional. Os oito rodapés têm links para Termos e Privacidade.
- O aviso exige novo aceite para iniciar Google Analytics na home e no linkbio. Preferências de cookies permite revogar a escolha, desligar a tag e remover os cookies de medição do site. Cardápio, checkout e 404 ficam fora das métricas. O Clarity está desativado em todo o site.
- A política em HTML e Markdown explica que o checkout consulta o CEP no ViaCEP ao sair do campo e que o link do WhatsApp já contém os dados do pedido antes do envio à pizzaria. Os dois avisos aparecem no checkout. O endereço aceita preenchimento manual mesmo se a consulta falhar. A redação jurídica final de Termos e Privacidade e a necessidade de telefone e tipo de imóvel seguem para confirmação de Enzo e do cliente.
- Revalide com os cenários do teste HTTP, incluindo pesos mistos, curingas, rejeição por q=0, HEAD, Vary e Link. Os testes de consentimento não precisam carregar ferramentas de terceiros. Na prévia de navegador, bloqueie as tags de medição com uma política local para evitar tráfego de teste.

Para revalidar o adendo, use uma prévia com as chamadas externas bloqueadas ou interceptadas. Verifique visita nova, aceite legado, recusa, novo aceite, recarregamento, volta via cache, revogação e a página de erro. Preencha o checkout apenas com dados fictícios e intercepte ViaCEP e `window.open` para verificar que o primeiro leva só o CEP e que o link do WhatsApp contém a mensagem.
