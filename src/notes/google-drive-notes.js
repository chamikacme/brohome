// Drive operations share the Google connection lock with Tasks and Settings.
const googleDriveNotes = (() => {
    const { settings, cache, bodies, sync: syncKey } = googleTasks.notesKeys;
    const base = 'https://www.googleapis.com';
    const files = '/drive/v3/files';
    const uploads = '/upload/drive/v3/files';
    const folderName = 'BroHome Notes';
    const folderMime = 'application/vnd.google-apps.folder';
    const noteMime = 'text/markdown';
    const fields = 'id,name,description,modifiedTime';
    const filePath = (id) => files + '/' + encodeURIComponent(id);
    const query = (path, params) => path + '?' + new URLSearchParams(params);
    const json = (method, data) => ({
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
    });

    async function request(path, options, connectionId) {
        const response = await googleTasks.authorizedRequest((token) => fetch(base + path, {
            ...options,
            headers: { ...options?.headers, Authorization: 'Bearer ' + token },
            signal: AbortSignal.timeout(20000)
        }), { drive: true, connectionId });
        if (response.ok) return response;

        const { error } = await response.json().catch(() => ({}));
        const reasons = (error?.errors || []).map(({ reason }) => reason);
        const missingScope = reasons.includes('insufficientPermissions') ||
            error?.details?.some(({ reason }) => reason === 'ACCESS_TOKEN_SCOPE_INSUFFICIENT');
        if (response.status === 403 && missingScope) {
            await googleTasks.markDriveScopeMissing();
            throw new Error('Authorize Google Drive for Notes in BroHome Settings.');
        }
        const failure = new Error(error?.message || 'Google Drive request failed (HTTP ' + response.status + ').');
        failure.status = response.status;
        throw failure;
    }

    async function readJson(path, options, connectionId) {
        return (await request(path, options, connectionId)).json();
    }

    async function list(params) {
        const results = [];
        const search = new URLSearchParams({ ...params, pageSize: 100 });
        do {
            const page = await readJson(files + '?' + search);
            results.push(...(page.files || []));
            if (!page.nextPageToken) return results;
            search.set('pageToken', page.nextPageToken);
        } while (true);
    }

    async function folderExists(id) {
        try {
            const info = await readJson(query(filePath(id), { fields: 'id,trashed' }));
            return !info.trashed;
        } catch (error) {
            if (error.status === 404) return false;
            throw error;
        }
    }

    async function folder() {
        const matches = await list({
            q: "name='" + folderName + "' and mimeType='" + folderMime + "' and trashed=false",
            fields: 'nextPageToken,files(id,name)'
        });
        const result = matches[0] || await readJson(query(files, { fields: 'id' }),
            json('POST', { name: folderName, mimeType: folderMime }));
        await chrome.storage.local.set({ [settings]: { folderId: result.id } });
        return result.id;
    }

    function listNotes(parent) {
        return list({
            q: "'" + parent + "' in parents and trashed=false and mimeType='" + noteMime + "'",
            orderBy: 'modifiedTime desc',
            fields: 'nextPageToken,files(' + fields + ')'
        });
    }

    async function sync() {
        const stored = await chrome.storage.local.get([settings, bodies]);
        const parent = stored[settings]?.folderId;
        let notes = await listNotes(parent || await folder());
        // Drive can return an empty list when the saved parent no longer exists.
        if (parent && !notes.length && !await folderExists(parent)) {
            notes = await listNotes(await folder());
        }
        const knownIds = new Set(notes.map(({ id }) => id));
        const previousBodies = stored[bodies] || [];
        const remaining = previousBodies.filter(({ id }) => knownIds.has(id));
        await chrome.storage.local.set({
            [cache]: notes,
            [syncKey]: { lastSyncedAt: Date.now() },
            ...(remaining.length !== previousBodies.length && { [bodies]: remaining })
        });
        return notes;
    }

    async function refreshList() {
        try {
            return await sync();
        } catch (error) {
            const { auth } = await googleTasks.read();
            if (googleTasks.hasDriveScope(auth)) {
                const { [syncKey]: previous } = await chrome.storage.local.get(syncKey);
                await chrome.storage.local.set({
                    [syncKey]: { lastSyncedAt: previous?.lastSyncedAt || null, error: error.message }
                });
            }
            throw error;
        }
    }

    async function getCached(id, connectionId) {
        const authKey = googleTasks.keys.auth;
        const stored = await chrome.storage.local.get([authKey, bodies]);
        const auth = stored[authKey];
        if (!googleTasks.hasDriveScope(auth) || auth.connectionId !== connectionId) return null;
        return stored[bodies]?.find((item) => item.id === id) || null;
    }

    async function get(id, connectionId) {
        const path = filePath(id);
        try {
            const { trashed, mimeType, ...note } = await readJson(
                query(path, { fields: fields + ',trashed,mimeType' }), null, connectionId);
            if (trashed || mimeType !== noteMime) {
                const error = new Error('This note is unavailable.');
                error.status = 404;
                throw error;
            }
            const cached = await getCached(id, connectionId);
            const content = cached?.modifiedTime && cached.modifiedTime === note.modifiedTime
                ? cached.content
                : await (await request(query(path, { alt: 'media' }), null, connectionId)).text();
            await updateCache(id, note, content, false);
            return { ...note, content };
        } catch (error) {
            if (error.status === 404) await updateCache(id);
            throw error;
        }
    }

    async function updateCache(id, note, content, addToList = true) {
        try {
            const stored = await chrome.storage.local.get([cache, bodies]);
            const notes = (stored[cache] || []).filter((item) => item.id !== id);
            if (note && (addToList || stored[cache]?.some((item) => item.id === id))) notes.push(note);
            notes.sort((a, b) => (b.modifiedTime || '').localeCompare(a.modifiedTime || ''));
            const recent = (stored[bodies] || []).filter((item) => item.id !== id);
            if (note) recent.unshift({ ...note, content });
            // Bound the body cache independently of the list so large notes stay lazy.
            let remaining = 500000;
            const cachedBodies = recent.slice(0, 20).filter((item) => {
                const size = JSON.stringify(item).length;
                if (size > remaining) return false;
                remaining -= size;
                return true;
            });
            await chrome.storage.local.set({ [cache]: notes, [bodies]: cachedBodies });
        } catch (error) {
            console.warn('Could not update the Notes cache.', error);
        }
    }

    function buildNoteSnippet(markdownContent, maxLength = 120) {
        const text = markdownContent
            .replace(/^[ \t]{0,3}(?:`{3,}|~{3,}).*$/gm, '')
            .replace(/!?\[([^\]]*)\]\([^)]+\)/g, '$1')
            .replace(/^[ \t]{0,3}(?:>[ \t]*)*(?:#{1,6}[ \t]+|[-+*][ \t]+|\d+[.)][ \t]+)?/gm, '')
            .replace(/^(?:[ \t]*[-*_]){3,}[ \t]*$/gm, '')
            .replace(/(\*{1,3}|_{1,3}|~{2}|`+)(?=\S)([^\n]+?)(?<=\S)\1/g, '$2')
            .replace(/\s+/g, ' ').trim();
        return Array.from(text).slice(0, maxLength).join('').trimEnd();
    }

    async function save({ id, title, content, connectionId }) {
        const metadata = {
            name: title.trim() || 'Untitled note',
            description: buildNoteSnippet(content)
        };
        if (!id) {
            // Check the editor's connection before creating or looking up the destination folder.
            const { auth } = await googleTasks.read();
            if (!googleTasks.hasDriveScope(auth) || auth.connectionId !== connectionId) {
                throw new Error('Connect Google Drive in Settings, then reopen the editor from BroHome.');
            }
            const { [settings]: stored } = await chrome.storage.local.get(settings);
            const parent = stored?.folderId;
            metadata.parents = [parent && await folderExists(parent) ? parent : await folder()];
            metadata.mimeType = noteMime;
        }

        const boundary = 'BroHome-' + crypto.randomUUID();
        const body = new Blob([
            '--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n',
            JSON.stringify(metadata),
            '\r\n--' + boundary + '\r\nContent-Type: text/markdown; charset=UTF-8\r\n\r\n',
            content, '\r\n--' + boundary + '--\r\n'
        ]);
        const path = id ? uploads + '/' + encodeURIComponent(id) : uploads;
        const saved = await readJson(query(path, { uploadType: 'multipart', fields }), {
            method: id ? 'PATCH' : 'POST',
            headers: { 'Content-Type': 'multipart/related; boundary=' + boundary },
            body
        }, connectionId);
        await updateCache(saved.id, saved, content);
        return saved;
    }

    async function trash(id, connectionId) {
        try {
            await request(filePath(id), json('PATCH', { trashed: true }), connectionId);
        } catch (error) {
            if (error.status !== 404) throw error;
        }
        await updateCache(id);
    }

    return {
        sync: () => googleTasks.withLock(refreshList),
        getCached,
        get: (...args) => googleTasks.withLock(() => get(...args)),
        save: (draft) => googleTasks.withLock(() => save(draft)),
        trashLocked: trash
    };
})();
