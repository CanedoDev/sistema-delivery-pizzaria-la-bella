const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {test} = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const json = file => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
const data = json('assets/agent-catalog.json');
const tools = json('assets/agent-tools.json');
const script = fs.readFileSync(path.join(root, 'js/webmcp.js'), 'utf8');
const origin = process.env.TEST_AGENT_ORIGIN;

test('Valores do catálogo, Markdown e MenuItem têm a mesma fonte', () => {
    const page = fs.readFileSync(path.join(root, 'cardapio.html'), 'utf8');
    const menu = JSON.parse(page.match(/<script type="application\/ld\+json">\s*([\s\S]+?)<\/script>/)[1])
        ['@graph'].find(node => node['@type'] === 'Menu');
    const menuItems = menu.hasMenuSection.flatMap(section => section.hasMenuItem);
    const catalog = vm.runInNewContext(fs.readFileSync(path.join(root, 'js/pizzaJson.js'), 'utf8') + '\npizzaJson');
    assert.equal(menuItems.length, catalog.length);
    assert.equal(data.items.length, catalog.length);
    for (const item of catalog) {
        const apiItem = data.items.find(row => row.id === item.id);
        const schemaItem = menuItems.find(row => row['@id'].endsWith('#item-' + item.id));
        const prices = item.typeRules
            ? Object.values(item.typeRules).flatMap(type => type.price)
            : [item.price].flat();
        assert.deepEqual([...new Set(apiItem.prices.map(option => option.price))], [...new Set(prices)]);
        assert.deepEqual(schemaItem.offers.map(offer => Number(offer.price)), apiItem.prices.map(option => option.price));
        assert.equal(Boolean(apiItem.availableOn), Boolean(item.dayOfWeek));
    }
});

for (const contextProperty of ['document', 'navigator', null]) {
    test('WebMCP: ' + (contextProperty || 'fallback sem API'), async () => {
        const registered = [];
        const requests = [];
        const globals = {
            document: {}, navigator: {},
            fetch: async route => {
                requests.push(route);
                return {ok: true, json: () => route.endsWith('tools.json') ? tools : data};
            }
        };
        if (contextProperty) globals[contextProperty].modelContext = {registerTool: tool => registered.push(tool)};
        await vm.runInNewContext(script, globals);
        if (!contextProperty) {
            assert.deepEqual(requests, []);
            return;
        }
        assert.deepEqual(registered.map(tool => tool.name), tools.map(tool => tool.name));
        const search = JSON.parse(await registered[0].execute({busca: 'mucarela'}));
        assert.ok(search.items.some(item => item.name === 'Muçarela'));
        assert.ok(JSON.parse(await registered[0].execute({busca: 14})).error);
        assert.equal(JSON.parse(await registered[1].execute()).timeZone, 'America/Sao_Paulo');
        const order = JSON.parse(await registered[2].execute());
        assert.equal(order.cardapio, data.store.menuUrl);
        assert.equal(new URL(order.whatsapp).search, '');
    });
}

test('Apache negocia seis páginas e publica descoberta e MCP somente leitura', {skip: !origin}, async () => {
    const get = (route, accept = '*/*') => fetch(origin + route, {headers: {accept}});
    const pages = {'/':'index', '/cardapio':'cardapio','/sobre':'sobre','/contato':'contato','/termos':'termos','/privacidade':'privacidade'};
    await Promise.all(Object.entries(pages).map(async ([route, slug]) => {
        const scenarios = new Map([
            ['*/*', 'html'],
            ['text/markdown', 'markdown'],
            ['text/markdown;q=0', 'html'],
            ['text/html;q=1, text/markdown;q=0.1', 'html'],
            ['text/markdown;q=0.125, text/html;q=0.2', 'html'],
            ['text/html;q=0.1, text/markdown;q=0.9', 'markdown'],
            ['text/*;q=0.8, text/html;q=0.1, text/markdown;q=0.2', 'markdown'],
            ['text/*;q=0.8, text/markdown;q=0.2', 'html'],
            ['text/html;q=0.000, text/markdown;q=0', 'unavailable'],
        ]);
        const direct = await get('/' + slug + '.md');
        assert.equal(direct.status, 200);
        const source = await direct.text();
        for (const [accept, type] of scenarios) {
            const response = await get(route, accept);
            assert.equal(response.status, type === 'unavailable' ? 406 : 200, route + ' ' + accept);
            assert.match(response.headers.get('vary'), /\baccept\b/i, route);
            assert.ok(response.headers.get('link').includes('</llms.txt>'));
            assert.ok(response.headers.get('link').includes('</' + slug + '.md>; rel="alternate"'));
            if (type === 'unavailable') continue;
            assert.ok(response.headers.get('content-type').startsWith('text/' + type));
            if (type === 'markdown') assert.equal(await response.text(), source);
        }
        const head = await fetch(origin + route, {method: 'HEAD', headers: {accept: 'text/markdown'}});
        assert.equal(head.status, 200);
        assert.match(head.headers.get('content-type'), /^text\/markdown/);
        assert.equal(await head.text(), '');
    }));
    assert.match(await (await get('/robots.txt')).text(), /search=yes, ai-input=yes, ai-train=no/);
    assert.match(await (await get('/llms.txt')).text(), /25660-008/);
    const oldCard = await get('/.well-known/mcp/server-card.json');
    const card = await get('/mcp/server-card', 'application/mcp-server-card+json');
    const catalog = await get('/.well-known/ai-catalog.json');
    assert.match(card.headers.get('content-type'), /^application\/mcp-server-card\+json/);
    assert.equal(oldCard.headers.get('access-control-allow-origin'), '*');
    assert.match(catalog.headers.get('content-type'), /^application\/ai-catalog\+json/);
    const legacy = await oldCard.json();
    assert.equal((await card.json()).remotes[0].url, legacy.transport.endpoint);
    assert.ok((await catalog.json()).entries[0].url.endsWith('/mcp/server-card'));
    const rpc = (method, params, id = 1, headers = {}) => fetch(origin + '/mcp', {
        method: 'POST',
        headers: {accept: 'application/json, text/event-stream', 'content-type': 'application/json', ...headers},
        body: JSON.stringify({jsonrpc:'2.0', method, params, id})
    });
    const initialize = await (await rpc('initialize', {protocolVersion: '2025-11-25'})).json();
    assert.deepEqual(initialize.result.capabilities, legacy.capabilities);
    const notification = await rpc('notifications/initialized', {}, null);
    assert.equal(notification.status, 400);
    const acceptedNotification = await fetch(origin + '/mcp', {
        method: 'POST',
        headers: {'content-type':'application/json'},
        body: JSON.stringify({jsonrpc:'2.0', method:'notifications/initialized'})
    });
    assert.equal(acceptedNotification.status, 202);
    const listed = await (await rpc('tools/list', {})).json();
    assert.deepEqual(listed.result.tools, tools);
    const search = await (await rpc('tools/call', {name:'consultar_cardapio', arguments:{busca:'mucarela'}})).json();
    assert.ok(search.result.structuredContent.items.some(item => item.name === 'Muçarela'));
    const order = await (await rpc('tools/call', {name:'iniciar_pedido', arguments:{}})).json();
    assert.equal(new URL(order.result.structuredContent.whatsapp).search, '');
    assert.equal((await rpc('tools/list', {}, 7, {origin:'https://origin.invalid'})).status, 403);
    assert.equal((await get('/mcp')).status, 405);
});

const consentScript = fs.readFileSync(path.join(root, 'js/cookie-banner.js'), 'utf8');

function simulateConsent(initialChoice, options = {measure: ''}) {
    const clicks = new Map();
    const events = new Map();
    const loads = [];
    const cookiesDeleted = [];
    let choice = initialChoice;
    let reloadCount = 0;
    let removed = false;
    const preferences = {addEventListener: (_, callback) => clicks.set('preferences', callback), focus() {}};
    const buttons = ['accepted', 'rejected'].map(choice => ({
        dataset: {choice}, focus() {}, addEventListener: (_, callback) => clicks.set(choice, callback)
    }));
    const document = {
        currentScript: {dataset: options},
        referrer: 'https://wa.me/55000000000?text=FICTICIO',
        get cookie() { return '_ga=test; _ga_ABC=test; other=keep'; },
        set cookie(value) { cookiesDeleted.push(value); },
        head: {appendChild: script => loads.push(script.src)},
        body: {appendChild() {}},
        querySelector: () => preferences,
        createElement: type => type === 'div' ? {
            classList: {add() {}, remove() {}},
            setAttribute() {}, remove() {}, addEventListener() {},
            querySelectorAll: () => buttons,
            querySelector: () => buttons[1]
        } : {remove() { removed = true; }}
    };
    const location = {
        href: 'http://localhost/?text=FICTICIO#fragment',
        hostname: 'localhost', hash: '', reload() { reloadCount += 1; }
    };
    const window = {location, addEventListener: (event, callback) => events.set(event, callback)};
    vm.runInNewContext(consentScript, {
        document, window, location, URL, setTimeout: run => run(), requestAnimationFrame: run => run(),
        localStorage: {getItem: () => choice, setItem: (_, value) => { choice = value; }}
    });
    return {loads, window, clicks, events, cookiesDeleted, choice: () => choice,
        reloads: () => reloadCount, removed: () => removed, externalChoice: value => { choice = value; }};
}

test('Medição usa novo aceite na home e no linkbio, sem tag no cardápio ou na 404', () => {
    for (const file of ['index.html', 'cardapio.html', 'linkbio.html', '404.html']) {
        const markup = fs.readFileSync(path.join(root, file), 'utf8');
        assert.doesNotMatch(markup, /googletagmanager\.com|clarity\.ms\/tag|gtag\s*\(/);
        if (file === '404.html') assert.doesNotMatch(markup, /cookie-banner\.js/);
        else assert.match(markup, /cookie-banner\.js\?v=\d+"/);
        assert.equal(markup.includes('data-measure'), ['index.html', 'linkbio.html'].includes(file));
    }
    const fresh = simulateConsent(null);
    const refused = simulateConsent(null);
    const savedRejection = simulateConsent('rejected');
    const menu = simulateConsent('accepted', {});
    refused.clicks.get('rejected')();
    for (const scenario of [fresh, refused, savedRejection, menu]) {
        assert.deepEqual(scenario.loads, []);
        assert.equal(scenario.window.dataLayer, undefined);
        assert.equal(scenario.window['ga-disable-G-YB0XWB4P99'], true);
    }
    assert.equal(refused.choice(), 'rejected');
    fresh.clicks.get('accepted')();
    assert.equal(fresh.choice(), 'accepted');
    const savedAcceptance = simulateConsent('accepted');
    for (const scenario of [fresh, savedAcceptance]) {
        assert.equal(scenario.loads.length, 1);
        const config = scenario.window.dataLayer.find(call => call[0] === 'config')[2];
        assert.equal(config.page_location, 'http://localhost/');
        assert.equal(config.page_referrer, 'https://wa.me/55000000000');
        assert.equal(scenario.window.clarity, undefined);
    }
});

test('Revogação desativa imediatamente, apaga cookies e recarrega sem medição', () => {
    const current = simulateConsent('accepted');
    current.clicks.get('preferences')({preventDefault() {}});
    current.clicks.get('rejected')();
    assert.equal(current.choice(), 'rejected');
    assert.equal(current.window['ga-disable-G-YB0XWB4P99'], true);
    assert.equal(current.removed(), true);
    assert.equal(current.reloads(), 1);
    assert.ok(current.cookiesDeleted.some(cookie => cookie.startsWith('_ga=;')));
    assert.ok(!current.cookiesDeleted.some(cookie => cookie.startsWith('other')));
    assert.deepEqual(simulateConsent(current.choice()).loads, []);
});

test('Revogação em outra aba e retorno de página em cache desativam a medição', () => {
    for (const event of ['storage', 'pageshow']) {
        const page = simulateConsent('accepted');
        page.events.get('pagehide')();
        page.externalChoice('rejected');
        page.events.get(event)({persisted: true, key: 'cookie_consent_v2'});
        assert.equal(page.window['ga-disable-G-YB0XWB4P99'], true);
        assert.equal(page.reloads(), 1);
    }
});

test('Âncoras da home e do cardápio resolvem e todos os rodapés ligam às páginas legais', () => {
    const files = ['index.html','cardapio.html','sobre.html','contato.html','termos.html','privacidade.html','linkbio.html','404.html'];
    const pages = new Map(files.map(file => [file, fs.readFileSync(path.join(root, file), 'utf8')]));
    for (const [file, html] of pages) {
        const footer = html.match(/<footer\b[\s\S]*?<\/footer>/)?.[0] || '';
        assert.match(footer, /href="\/termos"/, file);
        assert.match(footer, /href="\/privacidade"/, file);
    }
    const local = 'https://pizzarialabellapetropolis.com.br';
    for (const file of ['index.html','cardapio.html']) {
        const html = pages.get(file);
        const anchors = [...html.matchAll(/<a\b[^>]*\bhref="([^"]*#[^"]+)"/g)];
        for (const [, href] of anchors) {
            const url = new URL(href.replaceAll('&#39;', "'").replaceAll('&amp;', '&'), file === 'index.html' ? local : local + '/cardapio');
            if (!url.hash || url.origin !== local || !['/', '/cardapio'].includes(url.pathname)) continue;
            const destination = pages.get(url.pathname === '/' ? 'index.html' : 'cardapio.html');
            assert.ok(destination.includes('id="' + decodeURIComponent(url.hash.slice(1)) + '"'), file + ': ' + href);
        }
    }
    assert.match(pages.get('cardapio.html'), /href="\/sobre" class="nav-link"/);
});

test('Checkout identifica os dados que entram no link e mantém o aviso junto ao botão', () => {
    const page = fs.readFileSync(path.join(root, 'cardapio.html'), 'utf8');
    assert.match(page, /id="checkout-whatsapp-help">Seu nome, telefone e endereço seguem no link[^<]*<a href="\/privacidade">Política de Privacidade<\/a>\.<\/p>\s*<button[^>]+aria-describedby="checkout-whatsapp-help">Abrir WhatsApp<\/button>/);
    for (const file of ['index.html','cardapio.html']) {
        assert.doesNotMatch(fs.readFileSync(path.join(root, file), 'utf8'), /js\/security\.js/);
    }
});

test('Apache protege arquivos internos e aplica políticas de segurança', {skip: !origin}, async () => {
    const get = route => fetch(origin + route, {method: 'HEAD', redirect: 'manual', signal: AbortSignal.timeout(5000)});
    for (const route of ['/README.md','/readme.MD','/skills-lock.json','/docs/agent-ready.md','/.git/config','/js/security.js?v=13']) {
        const response = await get(route);
        assert.equal(response.status, 403, route);
        assert.equal(response.headers.get('permissions-policy'), 'camera=(), microphone=(), geolocation=()');
    }
    for (const route of ['/', '/cardapio', '/index.md', '/cardapio.md', '/sobre.md', '/contato.md', '/termos.md', '/privacidade.md', '/llms.txt', '/.well-known/ai-catalog.json']) {
        const response = await get(route);
        assert.equal(response.status, 200, route);
        assert.equal(response.headers.get('permissions-policy'), 'camera=(), microphone=(), geolocation=()', route);
        assert.equal(response.headers.get('strict-transport-security'), origin.startsWith('https:') ? 'max-age=31536000' : null, route);
    }
});
