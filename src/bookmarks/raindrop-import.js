// Raindrop is used only for the one-time migration.
const raindropImport = (() => {
    const tokenKey = 'raindrop_token';
    const legacyKeys = [tokenKey, 'raindrop_homepage_cache', 'raindrop_all_cache',
        'raindrop_tools_cache', 'raindrop_collections_cache', 'raindrop_cache_time'];

    async function fetchLibrary(token) {
        async function request(path) {
            const response = await fetch('https://api.raindrop.io/rest/v1/' + path, {
                headers: { Authorization: 'Bearer ' + token },
                signal: AbortSignal.timeout(20000)
            });
            if (!response.ok) throw new Error('Raindrop import failed (HTTP ' + response.status + ').');
            const data = await response.json();
            if (data.result === false || !Array.isArray(data.items)) {
                throw new Error('Raindrop returned an incomplete library. Try importing again.');
            }
            return data;
        }

        const [root, nested] = await Promise.all([request('collections'), request('collections/childrens')]);
        const collections = [...new Map([...root.items, ...nested.items]
            .map(({ _id, title }) => [_id, { _id, title }])).values()];
        const items = [];
        const ids = new Set();
        const perPage = 50;
        let total;
        for (let page = 0; ; page++) {
            const data = await request('raindrops/0?sort=-created&perpage=' + perPage + '&page=' + page);
            total ??= data.count;
            for (const item of data.items) {
                if (item._id == null || typeof item.link !== 'string' || ids.has(item._id) ||
                    (item.tags != null && !Array.isArray(item.tags))) {
                    throw new Error('Raindrop returned an inconsistent library. Try importing again.');
                }
                ids.add(item._id);
                const { _id, link, title, tags, domain, cover, excerpt, created, collection } = item;
                items.push({ _id, link, title, tags: tags ?? [], domain, cover, excerpt, created,
                    collectionId: collection?.$id });
            }
            if (data.items.length < perPage) break;
        }
        if (Number.isInteger(total) && total !== items.length) {
            throw new Error('The Raindrop library changed during import. Try importing again.');
        }
        return { items, collections };
    }

    return { tokenKey, legacyKeys, fetchLibrary };
})();
