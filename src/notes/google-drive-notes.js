// Drive operations share the Google connection lock with Tasks and Settings.
const googleDriveNotes = (() => {
    const { settings, cache, bodies, sync: syncKey } = googleTasks.notesKeys;
    const files = '/drive/v3/files';
    const uploads = '/upload/drive/v3/files';
    const noteMime = 'text/markdown';
    const fields = 'id,name,description,modifiedTime';
    const filePath = (id) => files + '/' + encodeURIComponent(id);
    const query = (path, params) => path + '?' + new URLSearchParams(params);
    const json = (method, data) => ({
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
    });

    async function readJson(path, options, connectionId) {
        return (await googleDriveRequest(path, options, connectionId)).json();
    }

    function listNotes(parent, noteFields = fields) {
        return broHomeDrive.list({
            q: "'" + parent + "' in parents and trashed=false and mimeType='" + noteMime + "'",
            orderBy: 'modifiedTime desc',
            fields: 'nextPageToken,files(' + noteFields + ')'
        });
    }

    async function noteFolder(destination) {
        const { [settings]: stored } = await chrome.storage.local.get(settings);
        if (stored?.dataFolderId === destination.id) return destination.id;

        const sources = new Set([...destination.previousFolders, stored?.folderId]);
        sources.delete(undefined);
        sources.delete(destination.id);
        for (const source of sources) {
            const notes = await listNotes(source, 'id,parents');
            for (const { id, parents } of notes) {
                await broHomeDrive.move(id, parents, destination.id);
            }
        }
        await chrome.storage.local.set({ [settings]: { dataFolderId: destination.id } });
        return destination.id;
    }

    async function sync() {
        const stored = await chrome.storage.local.get(bodies);
        const destination = await broHomeDrive.folder();
        let parent = await noteFolder(destination);
        let notes = await listNotes(parent);
        if (!notes.length) {
            parent = await noteFolder(await broHomeDrive.folder({ verify: true }));
            if (parent !== destination.id) notes = await listNotes(parent);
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
                : await (await googleDriveRequest(query(path, { alt: 'media' }), null, connectionId)).text();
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
            metadata.parents = [await noteFolder(await broHomeDrive.folder({ verify: true }))];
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
            await googleDriveRequest(filePath(id), json('PATCH', { trashed: true }), connectionId);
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
