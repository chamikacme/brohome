const googleDriveBookmarks = (() => {
    const { cache: cacheKey } = googleTasks.bookmarkKeys;
    const files = '/drive/v3/files';
    const uploads = '/upload/drive/v3/files';
    const maxCacheAge = 5 * 60 * 1000;
    const schema = 'brohome-bookmarks-v1';
    const legacyDockOrderKey = 'dock_item_order';

    function normalizeDockOrder(order) {
        return Array.isArray(order) ? [...new Set(order.filter(id => typeof id === 'string'))] : null;
    }

    async function findFile() {
        const query = new URLSearchParams({
            q: "trashed=false and appProperties has { key='brohomeLibrary' and value='" + schema + "' }",
            fields: 'nextPageToken,files(id,parents)',
            orderBy: 'createdTime',
            pageSize: '1'
        });
        do {
            const page = await googleDriveRequest(files + '?' + query, { cache: 'no-store' }).then(response => response.json());
            if (page.files?.length) return page.files[0];
            if (!page.nextPageToken) return null;
            query.set('pageToken', page.nextPageToken);
        } while (true);
    }

    async function readLibrary(fileId) {
        const response = await googleDriveRequest(files + '/' + encodeURIComponent(fileId) + '?alt=media', {
            cache: 'no-store'
        });
        const library = await response.json();
        if (library?.schema !== schema || !Array.isArray(library.items) || !Array.isArray(library.collections)) {
            throw new Error('The BroHome bookmark file has an unsupported format.');
        }
        return { library, etag: response.headers.get('ETag') };
    }

    async function writeLibrary(fileId, snapshot, library) {
        await googleDriveRequest(uploads + '/' + encodeURIComponent(fileId) + '?uploadType=media', {
            method: 'PATCH',
            headers: {
                'Content-Type': 'application/json; charset=UTF-8',
                ...(snapshot.etag && { 'If-Match': snapshot.etag })
            },
            body: JSON.stringify(library)
        });
        return library;
    }

    function writeDockOrder(fileId, snapshot, dockOrder) {
        return writeLibrary(fileId, snapshot, { ...snapshot.library, dockOrder });
    }

    async function cacheLibrary(auth, fileId, folderId, library) {
        const entry = { connectionId: auth.connectionId, fileId, folderId, library, checkedAt: Date.now() };
        await chrome.storage.local.set({ [cacheKey]: entry });
        return entry;
    }

    async function loadLibrary(auth, file) {
        if (!file) return cacheLibrary(auth, null, null, null);
        const folder = await broHomeDrive.folder();
        const destination = file.parents?.includes(folder.id) ? folder
            : await broHomeDrive.folder({ verify: true });
        await broHomeDrive.move(file.id, file.parents, destination.id);
        const snapshot = await readLibrary(file.id);
        const { [legacyDockOrderKey]: saved } = await chrome.storage.local.get(legacyDockOrderKey);
        if (normalizeDockOrder(snapshot.library.dockOrder) === null && Array.isArray(saved) && saved.length) {
            const tools = new Set(snapshot.library.items.filter(item =>
                item.tags?.some(tag => typeof tag === 'string' && tag.trim().replace(/^#/, '').toLowerCase() === 'tools')
            ).map(item => String(item._id ?? item.link)));
            const order = normalizeDockOrder(saved).filter(id => tools.has(id));
            if (order.length) {
                try {
                    const library = await writeDockOrder(file.id, snapshot, order);
                    return cacheLibrary(auth, file.id, destination.id, library);
                } catch (error) {
                    if (error.status !== 412) throw error;
                    const updated = await readLibrary(file.id);
                    return cacheLibrary(auth, file.id, destination.id, updated.library);
                }
            }
        }
        return cacheLibrary(auth, file.id, destination.id, snapshot.library);
    }

    function saveDockOrder(order, connectionId) {
        return googleTasks.withLock(async () => {
            const { auth } = await googleTasks.read();
            if (!googleTasks.hasDriveScope(auth) || auth.connectionId !== connectionId) {
                throw new Error('The Google connection changed. Reopen BroHome and try again.');
            }
            const { [cacheKey]: cache } = await chrome.storage.local.get(cacheKey);
            if (!cache?.fileId || cache.connectionId !== connectionId) {
                throw new Error('Sync your bookmark library before reordering the dock.');
            }
            const snapshot = await readLibrary(cache.fileId);
            const library = await writeDockOrder(cache.fileId, snapshot, normalizeDockOrder(order));
            return cacheLibrary(auth, cache.fileId, cache.folderId, library);
        });
    }

    function sync(force = false) {
        return googleTasks.withLock(async () => {
            const stored = await chrome.storage.local.get([googleTasks.keys.auth, googleTasks.driveFolderKey, cacheKey]);
            const auth = stored[googleTasks.keys.auth];
            if (!googleTasks.hasDriveScope(auth)) return null;
            const cache = stored[cacheKey];
            const currentFolder = stored[googleTasks.driveFolderKey];
            const migrated = cache?.fileId ? cache.folderId && cache.folderId === currentFolder?.id : true;
            if (!force && migrated && cache?.connectionId === auth.connectionId && Date.now() - cache.checkedAt < maxCacheAge) {
                return cache;
            }
            return loadLibrary(auth, await findFile());
        });
    }

    async function uploadLibrary(library, folderId) {
        const boundary = 'BroHome-' + crypto.randomUUID();
        const metadata = {
            name: 'BroHome Bookmarks.json',
            mimeType: 'application/json',
            parents: [folderId],
            appProperties: { brohomeLibrary: schema }
        };
        const body = new Blob([
            '--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n',
            JSON.stringify(metadata),
            '\r\n--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n',
            JSON.stringify(library),
            '\r\n--' + boundary + '--\r\n'
        ]);
        return googleDriveRequest(uploads + '?uploadType=multipart&fields=id', {
            method: 'POST',
            headers: { 'Content-Type': 'multipart/related; boundary=' + boundary },
            body
        }).then(response => response.json());
    }

    function addBookmark(input, connectionId) {
        return saveBookmark(input, connectionId, false);
    }

    function updateBookmark(input, connectionId) {
        return saveBookmark(input, connectionId, true);
    }

    function saveBookmark(input, connectionId, editing) {
        return googleTasks.withLock(async () => {
            const { auth } = await googleTasks.read();
            if (!googleTasks.hasDriveScope(auth) || auth.connectionId !== connectionId) {
                throw new Error('The Google connection changed. Reopen BroHome and try again.');
            }

            const found = await findFile();
            const snapshot = found && await readLibrary(found.id);
            const library = snapshot?.library ?? { schema, items: [], collections: [] };
            const url = new URL(input.link.trim());
            if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) {
                throw new Error('Enter an HTTP or HTTPS URL without embedded credentials.');
            }
            const tags = new Map(input.tags.split(',').map(tag => tag.trim().replace(/^#/, '').trim())
                .filter(Boolean).map(tag => [tag.toLowerCase(), tag]));
            const original = library.items.find(item => item._id === input.id);
            if (editing && !original) throw new Error('This bookmark is no longer in the library.');
            const item = {
                ...original,
                _id: input.id,
                title: input.title.trim() || url.hostname,
                link: url.href,
                domain: url.hostname,
                tags: [...tags.values()],
                excerpt: input.excerpt.trim(),
                collection: undefined,
                collectionId: library.collections.find(collection => String(collection._id) === input.collectionId)?._id,
                created: original?.created ?? new Date().toISOString()
            };
            const items = original
                ? library.items.map(entry => entry === original ? item : entry)
                : [item, ...library.items];
            const updated = { ...library, items };
            if (found) {
                await writeLibrary(found.id, snapshot, updated);
                return cacheLibrary(auth, found.id, found.parents?.[0] ?? null, updated);
            }
            const folder = await broHomeDrive.folder({ verify: true });
            const { id: fileId } = await uploadLibrary(updated, folder.id);
            return cacheLibrary(auth, fileId, folder.id, updated);
        });
    }

    function deleteBookmark(id, connectionId) {
        return googleTasks.withLock(async () => {
            const { auth } = await googleTasks.read();
            if (!googleTasks.hasDriveScope(auth) || auth.connectionId !== connectionId) {
                throw new Error('The Google connection changed. Reopen BroHome and try again.');
            }
            const found = await findFile();
            if (!found) throw new Error('The bookmark library is no longer available.');
            const snapshot = await readLibrary(found.id);
            const { library } = snapshot;
            const items = library.items.filter(item => item._id !== id);
            const updated = { ...library, items };
            if (Array.isArray(library.dockOrder)) {
                updated.dockOrder = library.dockOrder.filter(item => item !== String(id));
            }
            if (items.length !== library.items.length) await writeLibrary(found.id, snapshot, updated);
            return cacheLibrary(auth, found.id, found.parents?.[0] ?? null, updated);
        });
    }

    function importFromRaindrop(enteredToken) {
        return navigator.locks.request('brohome-bookmark-import', async () => {
            const existing = await sync(true);
            if (!existing) throw new Error('Connect Google Drive before importing bookmarks.');
            if (existing.library?.importedAt) return existing;

            const { [raindropImport.tokenKey]: savedToken } = await chrome.storage.local.get(raindropImport.tokenKey);
            const token = enteredToken || savedToken;
            if (!token) throw new Error('Enter a Raindrop test token to import your library.');
            const source = await raindropImport.fetchLibrary(token);

            return googleTasks.withLock(async () => {
                const { auth } = await googleTasks.read();
                if (!googleTasks.hasDriveScope(auth) || auth.connectionId !== existing.connectionId) {
                    throw new Error('The Google connection changed during import. Reopen Settings and try again.');
                }

                const found = await findFile();
                const snapshot = found && await readLibrary(found.id);
                if (snapshot?.library.importedAt) return loadLibrary(auth, found);
                const folder = await broHomeDrive.folder({ verify: true });
                const library = {
                    ...snapshot?.library,
                    schema,
                    importedAt: new Date().toISOString(),
                    items: [...(snapshot?.library.items ?? []), ...source.items],
                    collections: source.collections
                };
                let id = found?.id;
                if (id) await writeLibrary(id, snapshot, library);
                else ({ id } = await uploadLibrary(library, folder.id));
                const { library: verified } = await readLibrary(id);
                const folderId = !found || found.parents?.includes(folder.id) ? folder.id : null;
                const entry = await cacheLibrary(auth, id, folderId, verified);
                await chrome.storage.local.remove(raindropImport.legacyKeys);
                return entry;
            });
        });
    }

    return { cacheKey, legacyDockOrderKey, normalizeDockOrder, sync, saveDockOrder, addBookmark, updateBookmark, deleteBookmark, importFromRaindrop };
})();
