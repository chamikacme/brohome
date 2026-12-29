async function fetchCollections(token) {
    if (!token) return [];
    try {
        const [rootRes, childRes] = await Promise.allSettled([
            fetch('https://api.raindrop.io/rest/v1/collections', {
                headers: { 'Authorization': `Bearer ${token}` }
            }),
            fetch('https://api.raindrop.io/rest/v1/collections/childrens', {
                headers: { 'Authorization': `Bearer ${token}` }
            })
        ]);

        let colList = [];
        if (rootRes.status === 'fulfilled' && rootRes.value.ok) {
            const data = await rootRes.value.json();
            if (data.items) colList.push(...data.items);
        }
        if (childRes.status === 'fulfilled' && childRes.value.ok) {
            const data = await childRes.value.json();
            if (data.items) colList.push(...data.items);
        }
        return colList;
    } catch (e) {
        console.error('Failed to fetch collections:', e);
        return [];
    }
}

async function fetchRaindropTags(token) {
    if (!token) return [];
    try {
        const res = await fetch('https://api.raindrop.io/rest/v1/tags', {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        if (!res.ok) return [];
        const data = await res.json();
        return data.items || [];
    } catch (e) {
        console.error('Failed to fetch tags:', e);
        return [];
    }
}

async function fetchHomepageTaggedBookmarks(token, tags) {
    const targetTags = (tags && tags.length > 0) ? tags : ['homepage'];
    try {
        const results = await Promise.allSettled(
            targetTags.map(tag => {
                const cleanTag = tag.trim().replace(/^#/, '');
                const url = `https://api.raindrop.io/rest/v1/raindrops/0?search=${encodeURIComponent('#' + cleanTag)}&perpage=50&sort=-created`;
                return fetch(url, { headers: { 'Authorization': `Bearer ${token}` } })
                    .then(r => r.ok ? r.json() : { items: [] });
            })
        );

        const items = [];
        results.forEach(r => {
            if (r.status === 'fulfilled' && r.value.items) {
                items.push(...r.value.items);
            }
        });
        return items;
    } catch (e) {
        console.error('Failed to fetch tagged bookmarks:', e);
        return [];
    }
}

async function fetchToolsTaggedBookmarks(token) {
    if (!token) return [];
    try {
        const url = `https://api.raindrop.io/rest/v1/raindrops/0?search=${encodeURIComponent('#tools')}&perpage=50&sort=-created`;
        const res = await fetch(url, { headers: { 'Authorization': `Bearer ${token}` } });
        if (!res.ok) return [];
        const data = await res.json();
        return data.items || [];
    } catch (e) {
        console.error('Failed to fetch #tools bookmarks:', e);
        return [];
    }
}

async function fetchAllLibraryBookmarks(token) {
    let all = [];
    let page = 0;
    while (page < 5) {
        const url = `https://api.raindrop.io/rest/v1/raindrops/0?perpage=50&page=${page}&sort=-created`;
        const res = await fetch(url, { headers: { 'Authorization': `Bearer ${token}` } });
        if (!res.ok) break;
        const data = await res.json();
        const items = data.items || [];
        all.push(...items);
        if (items.length < 50) break;
        page++;
    }
    return all;
}
