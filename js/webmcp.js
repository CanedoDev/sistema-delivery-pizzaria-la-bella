(async () => {
    const context = typeof document.modelContext?.registerTool === 'function'
        ? document.modelContext
        : navigator.modelContext;
    if (typeof context?.registerTool !== 'function') return;

    const getJson = async (path, signal) => {
        const response = await fetch(path, {signal});
        if (!response.ok) throw new Error('Fonte de informações indisponível.');
        return response.json();
    };
    const normalize = text => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

    try {
        const definitions = await getJson('/assets/agent-tools.json');
        for (const definition of definitions) {
            await context.registerTool({
                ...definition,
                async execute(input = {}, {signal} = {}) {
                    const props = definition.inputSchema.properties;
                    if (!input || typeof input !== 'object' || Array.isArray(input)
                        || Object.entries(input).some(([key, value]) =>
                            !Object.hasOwn(props, key) || typeof value !== 'string' || value.length > props[key].maxLength)) {
                        return JSON.stringify({error: 'Verifique os campos da consulta antes de tentar novamente.'});
                    }

                    try {
                        const {store, items, currency, pricingNote} = await getJson('/assets/agent-catalog.json', signal);
                        if (definition.name === 'ver_horario') return JSON.stringify(store);
                        if (definition.name === 'iniciar_pedido') {
                            return JSON.stringify({
                                cardapio: store.menuUrl,
                                whatsapp: store.whatsappUrl,
                                instrucoes: 'Escolha os itens no cardápio. Confira e envie a mensagem do pedido pelo WhatsApp.'
                            });
                        }
                        const search = normalize(input.busca ?? '');
                        const category = normalize(input.categoria ?? '');
                        const matches = items.filter(item => (!category || normalize(item.category) === category)
                            && normalize(item.name + ' ' + item.description).includes(search));
                        return JSON.stringify({
                            currency, pricingNote, total: matches.length, items: matches.slice(0, 20), menuUrl: store.menuUrl
                        });
                    } catch (error) {
                        if (signal?.aborted) throw error;
                        return JSON.stringify({error: 'Consulte as informações diretamente em /cardapio ou /contato.'});
                    }
                }
            });
        }
    } catch (error) {
        console.debug('WebMCP indisponível.', error);
    }
})();
