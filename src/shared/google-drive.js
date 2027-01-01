async function googleDriveRequest(path, options, connectionId) {
    const response = await googleTasks.authorizedRequest((token) => fetch('https://www.googleapis.com' + path, {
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
        throw new Error('Authorize Google Drive in BroHome Settings.');
    }
    const failure = new Error(error?.message || 'Google Drive request failed (HTTP ' + response.status + ').');
    failure.status = response.status;
    throw failure;
}

// Call folder and move operations under the shared Google connection lock.
const broHomeDrive = (() => {
    const files = '/drive/v3/files';
    const folderMime = 'application/vnd.google-apps.folder';
    const folderKey = googleTasks.driveFolderKey;
    const filePath = id => files + '/' + encodeURIComponent(id);

    async function list(parameters) {
        const search = new URLSearchParams({ pageSize: 100, ...parameters });
        const results = [];
        do {
            const page = await googleDriveRequest(files + '?' + search).then(response => response.json());
            results.push(...(page.files || []));
            if (!page.nextPageToken) return results;
            search.set('pageToken', page.nextPageToken);
        } while (true);
    }

    function patch(id, parameters, metadata) {
        return googleDriveRequest(filePath(id) + '?' + new URLSearchParams(parameters), {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(metadata)
        }).then(response => response.json());
    }

    async function folderExists(id) {
        try {
            const info = await googleDriveRequest(filePath(id) + '?fields=trashed,mimeType')
                .then(response => response.json());
            return !info.trashed && info.mimeType === folderMime;
        } catch (error) {
            if (error.status === 404) return false;
            throw error;
        }
    }

    async function folder({ verify = false } = {}) {
        const { [folderKey]: cached } = await chrome.storage.local.get(folderKey);
        if (cached?.id && (!verify || await folderExists(cached.id))) return cached;

        const matches = await list({
            q: "trashed=false and mimeType='" + folderMime +
                "' and (name='BroHome Notes' or appProperties has { key='brohomeFolder' and value='data' })",
            fields: 'nextPageToken,files(id,appProperties)',
            orderBy: 'createdTime'
        });
        const destination = matches.find(item => item.appProperties?.brohomeFolder === 'data');
        const metadata = { name: 'BroHome Data', appProperties: { brohomeFolder: 'data' } };
        // Rename the old folder in place when possible, preserving every note and its ID.
        let id = destination?.id;
        if (!id && matches.length) {
            id = (await patch(matches[0].id, { fields: 'id' }, metadata)).id;
        } else if (!id) {
            const response = await googleDriveRequest(files + '?fields=id', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ...metadata, mimeType: folderMime })
            });
            id = (await response.json()).id;
        }

        const entry = { id, previousFolders: matches.map(item => item.id).filter(parent => parent !== id) };
        await chrome.storage.local.set({ [folderKey]: entry });
        return entry;
    }

    async function move(id, parents, destination, fields = 'id') {
        if (parents?.includes(destination)) return null;
        const parameters = { addParents: destination, fields };
        if (parents?.length) parameters.removeParents = parents.join(',');
        return patch(id, parameters, {});
    }

    return { list, folder, move };
})();
