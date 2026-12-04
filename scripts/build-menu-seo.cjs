const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const catalog = vm.runInNewContext(fs.readFileSync(path.join(root, 'js/pizzaJson.js'), 'utf8') + '\nJSON.parse(JSON.stringify(pizzaJson))');
const escape = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const groups = new Map();
for (const item of catalog) {
    if (!groups.has(item.category)) groups.set(item.category, []);
    groups.get(item.category).push(item);
}
const categoryFilter = {'Pizzas Tradicionais':'tradicionais','Pizzas Especiais':'especiais','Pizzas Doces':'doces','Pizzas Gourmet':'gourmet','Bebidas':'bebidas','Combos':'combos'};
const itemHref = item => item.name.includes('-') ? '/cardapio?filter=' + (categoryFilter[item.category] || 'all') : '/cardapio?modal=' + encodeURIComponent(item.name);
const sections = [...groups].map(([name, items]) => `                <h3>${escape(name)}</h3>\n                <ul>\n${items.map(item => `                    <li><a href="${escape(itemHref(item))}">${escape(item.name)}</a></li>`).join('\n')}\n                </ul>`).join('\n');
const markup = `<!-- SEO-MENU:START -->
        <section class="menu-text-list" aria-label="Lista de sabores da La Bella Pizza">
            <details>
                <summary>Consultar a lista de sabores e bebidas</summary>
                <p>Cardápio da La Bella Pizza no Bingen, Petrópolis. Escolha um item para consultar suas opções ou categoria no cardápio interativo.
                    Preços, tamanhos e disponibilidade estão no pedido. Se o cardápio não carregar, consulte o
                    <a href="https://wa.me/5524999323962" target="_blank" rel="noopener noreferrer">WhatsApp (24) 99932-3962</a>.</p>
${sections}
            </details>
        </section>
        <!-- SEO-MENU:END -->`;
const base = 'https://pizzarialabellapetropolis.com.br';
const menuUrl = base + '/cardapio';
const dayNames = {2: 'terça-feira'};
const promoNote = 'Consulte o cardápio no dia: promoção sujeita a feriados e vésperas.';

function pricedOptions(item) {
    if (typeof item.price === 'number') return [{option: item.name, price: item.price}];

    const variants = item.typeRules
        ? Object.entries(item.typeRules)
        : (item.types || ['']).map(type => [type, item]);

    return variants.flatMap(([type, variant]) => variant.sizes.map((size, index) => {
        const price = variant.price[index];
        if (!Number.isFinite(price) || price <= 0) throw Error('Preço inválido: ' + item.name + ' / ' + size);
        return {option: [type, size].filter(Boolean).join(' · '), price};
    }));
}

const items = catalog.map(item => ({
    id: item.id,
    name: item.name,
    category: item.category === 'PromocaoTerca' ? 'La Bella em Dobro' : item.category,
    description: item.description,
    url: base + (item.dayOfWeek ? '/cardapio?promo=terca' : itemHref(item)),
    image: base + '/' + item.img,
    prices: pricedOptions(item),
    ...(item.dayOfWeek ? {availableOn: dayNames[item.dayOfWeek], note: promoNote} : {})
}));

const groupedItems = new Map();
for (const item of items) {
    if (!groupedItems.has(item.category)) groupedItems.set(item.category, []);
    groupedItems.get(item.category).push(item);
}

const target = path.join(root, 'cardapio.html');
const old = fs.readFileSync(target, 'utf8');
const listPattern = /<!-- SEO-MENU:START -->[\s\S]*?<!-- SEO-MENU:END -->/;
const schemaPattern = /(<script type="application\/ld\+json">)\s*([\s\S]+?)\s*(<\/script>)/;
if (!listPattern.test(old) || !schemaPattern.test(old)) throw Error('Marcadores do cardápio ausentes.');

const next = old.replace(listPattern, () => markup).replace(schemaPattern, (_, open, raw, close) => {
    const schema = JSON.parse(raw);
    const menu = schema['@graph'].find(node => node['@type'] === 'Menu');
    menu.hasMenuSection = [...groupedItems].map(([name, sectionItems]) => ({
        '@type': 'MenuSection',
        name,
        hasMenuItem: sectionItems.map(item => ({
            '@type': 'MenuItem',
            '@id': menuUrl + '#item-' + item.id,
            name: item.name,
            description: item.description,
            url: item.url,
            image: item.image,
            offers: item.prices.map(option => ({
                '@type': 'Offer',
                name: option.option,
                price: option.price.toFixed(2),
                priceCurrency: 'BRL',
                url: item.url,
                ...(item.availableOn ? {description: 'Oferta de ' + item.availableOn + '. ' + item.note} : {})
            }))
        }))
    }));
    const formatted = JSON.stringify(schema, null, 2).replace(/</g, '\\u003c');
    return open + '\n' + formatted + '\n' + close;
});

const home = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const restaurant = JSON.parse(home.match(schemaPattern)[2])['@graph'].find(node => node['@type'] === 'Restaurant');
const store = {
    name: restaurant.name,
    address: restaurant.address,
    telephone: restaurant.telephone,
    openingHours: restaurant.openingHoursSpecification,
    timeZone: 'America/Sao_Paulo',
    url: restaurant.url,
    menuUrl,
    contactUrl: base + '/contato',
    whatsappUrl: 'https://wa.me/' + restaurant.telephone.replace(/[^0-9]/g, '')
};
const data = {store, currency: 'BRL', pricingNote: 'Preços do catálogo. Confirme adicionais, frete e promoções no cardápio.', items};
const money = new Intl.NumberFormat('pt-BR', {style: 'currency', currency: 'BRL'});
const markdown = [
    '# Cardápio da La Bella Pizza',
    '> Pizzas e bebidas da unidade do Bingen, em Petrópolis. ' + data.pricingNote,
    'Monte o pedido no [cardápio interativo](' + menuUrl + ').',
    ...[...groupedItems].map(([name, sectionItems]) => [
        '## ' + name,
        ...sectionItems.map(item => '- [' + item.name + '](' + item.url + '): ' + item.prices.map(
            x => x.option + ' ' + money.format(x.price)
        ).join(' | ') + (item.note ? '. ' + item.note : ''))
    ].join('\n'))
].join('\n\n') + '\n';

const outputs = new Map([
    [target, next],
    [path.join(root, 'cardapio.md'), markdown],
    [path.join(root, 'assets/agent-catalog.json'), JSON.stringify(data) + '\n']
]);
const normalized = value => value.replace(/\r\n/g, '\n');
const check = process.argv.includes('--check');
for (const [file, result] of outputs) {
    if (check) {
        if (!fs.existsSync(file) || normalized(fs.readFileSync(file, 'utf8')) !== normalized(result)) {
            throw Error(path.relative(root, file) + ': execute node scripts/build-menu-seo.cjs');
        }
    } else {
        fs.writeFileSync(file, file === target && old.includes('\r\n') ? normalized(result).replace(/\n/g, '\r\n') : result);
    }
}
console.log(`Cardápio HTML, JSON-LD, Markdown e dados de agentes: ${items.length} itens em ${groupedItems.size} categorias.`);
