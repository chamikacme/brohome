// Google Tasks OAuth and REST client. Call state-changing operations under withLock.
const googleTasks = (() => {
    const keys = {
        auth: 'google_tasks_auth',
        pending: 'google_tasks_pkce_pending',
        settings: 'google_tasks_settings',
        cache: 'google_tasks_cache',
        sync: 'google_tasks_sync_status'
    };
    const defaultRedirect = 'http://127.0.0.1:8080';
    const signIn = {
        storageKey: 'brohome_google_sign_in',
        messageType: 'brohome-google-sign-in'
    };
    const defaultList = '@default';
    const driveScope = 'https://www.googleapis.com/auth/drive.file';
    const scope = 'https://www.googleapis.com/auth/tasks ' + driveScope;
    const driveFolderKey = 'google_drive_brohome_folder';
    const bookmarkKeys = { cache: 'google_drive_bookmarks_cache' };
    const notesKeys = {
        settings: 'google_drive_notes_settings',
        cache: 'google_drive_notes_cache',
        bodies: 'google_drive_note_bodies',
        pins: 'google_drive_note_pins',
        sync: 'google_drive_notes_sync_status'
    };
    const hasDriveScope = (auth) => Boolean(auth?.scopes?.includes(driveScope));

    let packagedClient;

    function loadPackagedClient() {
        packagedClient ??= fetch(chrome.runtime.getURL('google-tasks-client.json'))
            .then(async (response) => {
                if (!response.ok) return null;
                const { installed } = await response.json();
                if (typeof installed?.client_id !== 'string' || !installed.client_id.trim()) return null;
                return {
                    clientId: installed.client_id.trim(),
                    clientSecret: typeof installed.client_secret === 'string' ? installed.client_secret.trim() : ''
                };
            })
            .catch(() => null);
        return packagedClient;
    }

    function withLock(operation) {
        return navigator.locks.request('brohome-google-tasks', operation);
    }

    async function read() {
        const stored = await chrome.storage.local.get(Object.values(keys));
        return {
            auth: stored[keys.auth],
            pending: stored[keys.pending],
            listId: stored[keys.settings]?.taskListId || defaultList,
            cache: stored[keys.cache],
            syncStatus: stored[keys.sync]
        };
    }

    // The existing Raindrop setter does not report quota or other storage failures.
    function save(data) {
        return chrome.storage.local.set(data);
    }

    function base64url(bytes) {
        return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }

    function authorizationUrl(pending) {
        const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
        url.search = new URLSearchParams({
            client_id: pending.clientId,
            redirect_uri: pending.redirectUri,
            response_type: 'code',
            scope: pending.scope || scope,
            access_type: 'offline',
            prompt: 'select_account consent',
            state: pending.state,
            code_challenge: pending.challenge,
            code_challenge_method: 'S256'
        });
        return url.href;
    }

    async function begin(clientId, redirectUri, { sameBrowser = false } = {}) {
        if (!clientId) throw new Error('Enter your Google OAuth client ID.');
        const redirect = URL.parse(redirectUri);
        if (!redirect || !['https:', 'http:'].includes(redirect.protocol) ||
            (redirect.protocol === 'http:' && !['127.0.0.1', '[::1]', 'localhost'].includes(redirect.hostname)) ||
            redirect.username || redirect.password || redirect.hash || redirect.search) {
            throw new Error('Enter an HTTP loopback or HTTPS redirect URL without a query or fragment.');
        }

        const codeVerifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
        const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(codeVerifier));
        const pending = {
            codeVerifier,
            challenge: base64url(new Uint8Array(digest)),
            state: base64url(crypto.getRandomValues(new Uint8Array(32))),
            redirectUri,
            scope,
            clientId,
            sameBrowser
        };
        await save({ [keys.pending]: pending });
        return authorizationUrl(pending);
    }

    function parseCode(value, pending) {
        const input = value.trim();
        if (/^[\w~.+/-]+={0,2}$/.test(input)) return input;

        const response = URL.parse(input);
        const expected = new URL(pending.redirectUri);
        if (!response || response.origin !== expected.origin || response.pathname !== expected.pathname ||
            response.username || response.password) {
            throw new Error('Paste the redirect URL shown after approving access, or the authorization code.');
        }
        if (response.searchParams.get('state') !== pending.state) {
            throw new Error('This redirect belongs to a different authorization attempt. Generate a fresh URL.');
        }
        if (response.searchParams.has('error')) throw new Error('Google did not grant access. Generate a fresh URL and try again.');
        const code = response.searchParams.get('code');
        if (!code) throw new Error('The redirect URL contains no authorization code.');
        return code;
    }

    async function requestToken(credentials, params) {
        const body = new URLSearchParams({ ...params, client_id: credentials.clientId });
        const bundled = await loadPackagedClient();
        const bundledSecret = bundled?.clientId === credentials.clientId ? bundled.clientSecret : '';
        const clientSecret = bundledSecret || credentials.clientSecret;
        if (clientSecret) body.set('client_secret', clientSecret);
        const response = await fetch('https://oauth2.googleapis.com/token', {
            method: 'POST',
            body,
            signal: AbortSignal.timeout(20000)
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !data.access_token) {
            if (data.error === 'invalid_grant') throw new Error('Google rejected or expired this grant. Generate a new authorization URL to reconnect.');
            if (['invalid_client', 'unauthorized_client'].includes(data.error)) {
                throw new Error('Google rejected the OAuth client. Check your client ID and client secret.');
            }
            throw new Error(`Google token request failed (HTTP ${response.status}).`);
        }
        return {
            ...credentials,
            accessToken: data.access_token,
            scopes: typeof data.scope === 'string' ? data.scope.split(/\s+/).filter(Boolean) : credentials.scopes || [],
            refreshToken: data.refresh_token || credentials.refreshToken,
            expiresAt: Date.now() + data.expires_in * 1000
        };
    }

    async function connect(value, clientSecret) {
        const { pending, auth: previousAuth } = await read();
        if (!pending) throw new Error('Generate an authorization URL first.');
        const auth = await requestToken({
            clientId: pending.clientId,
            connectionId: crypto.randomUUID(),
            scopes: pending.scope?.split(' ') || [],
            redirectUri: pending.redirectUri,
            ...(clientSecret && { clientSecret })
        }, {
            grant_type: 'authorization_code',
            code: parseCode(value, pending),
            code_verifier: pending.codeVerifier,
            redirect_uri: pending.redirectUri
        });
        if (!auth.refreshToken) throw new Error('Google returned no refresh token. Generate a new URL and grant access again.');

        const data = { [keys.auth]: auth, [keys.sync]: null, [notesKeys.cache]: null,
            [driveFolderKey]: null, [bookmarkKeys.cache]: null, [notesKeys.settings]: null, [notesKeys.bodies]: null, [notesKeys.pins]: null, [notesKeys.sync]: null };
        if (previousAuth) {
            data[keys.cache] = null;
            data[keys.settings] = { taskListId: defaultList };
        }
        await save(data);
        await chrome.storage.local.remove(keys.pending);
    }

    function disconnect() {
        return chrome.storage.local.remove([...Object.values(keys), ...Object.values(notesKeys), ...Object.values(bookmarkKeys), driveFolderKey]);
    }

    async function cancelPending(state) {
        const { pending } = await read();
        if (state && pending?.state === state) await chrome.storage.local.remove(keys.pending);
    }

    async function refresh(auth) {
        if (!auth.refreshToken) throw new Error('Reconnect Google Tasks to refresh access.');
        const refreshed = await requestToken(auth, {
            grant_type: 'refresh_token',
            refresh_token: auth.refreshToken
        });
        await save({ [keys.auth]: refreshed });
        return refreshed;
    }

    async function authorizedRequest(send, { drive = false, connectionId } = {}) {
        let { auth } = await read();
        if (!auth) throw new Error('Connect Google in BroHome Settings.');
        if (connectionId && auth.connectionId !== connectionId) {
            throw new Error('The Google connection changed. Reopen this note from BroHome.');
        }
        if (drive && !hasDriveScope(auth)) throw new Error('Authorize Google Drive in BroHome Settings.');
        if (auth.expiresAt <= Date.now() + 30000) auth = await refresh(auth);

        let response = await send(auth.accessToken);
        if (response.status === 401) {
            auth = await refresh(auth);
            response = await send(auth.accessToken);
        }
        return response;
    }

    async function markDriveScopeMissing() {
        const { auth } = await read();
        if (hasDriveScope(auth)) {
            await save({
                [keys.auth]: { ...auth, scopes: auth.scopes.filter((item) => item !== driveScope) },
                [notesKeys.cache]: null,
                [bookmarkKeys.cache]: null,
                [notesKeys.bodies]: null,
                [notesKeys.sync]: null
            });
        }
    }

    async function request(path, method = 'GET', payload) {
        const response = await authorizedRequest((token) => fetch(`https://tasks.googleapis.com/tasks/v1${path}`, {
            method,
            headers: {
                Authorization: `Bearer ${token}`,
                ...(payload && { 'Content-Type': 'application/json' })
            },
            body: payload && JSON.stringify(payload),
            signal: AbortSignal.timeout(20000)
        }));
        if (!response.ok) {
            const data = await response.json().catch(() => ({}));
            const error = new Error(data.error?.message || `Google Tasks request failed (HTTP ${response.status}).`);
            error.status = response.status;
            throw error;
        }
        return method === 'DELETE' || response.status === 204 ? null : response.json();
    }

    async function fetchPages(path, params) {
        const items = [];
        const query = new URLSearchParams(params);
        for (;;) {
            const page = await request(`${path}?${query}`);
            items.push(...(page.items || []));
            if (!page.nextPageToken) return items;
            query.set('pageToken', page.nextPageToken);
        }
    }

    function taskPath(listId, taskId) {
        const path = `/lists/${encodeURIComponent(listId)}/tasks`;
        return taskId ? `${path}/${encodeURIComponent(taskId)}` : path;
    }

    return {
        keys, notesKeys, bookmarkKeys, driveFolderKey, signIn, hasDriveScope, authorizedRequest, markDriveScopeMissing, defaultRedirect, defaultList, loadPackagedClient, withLock, read, authorizationUrl, begin, connect, disconnect, cancelPending,
        fetchLists: () => fetchPages('/users/@me/lists', { maxResults: 100 }),
        fetchTasks: (listId) => fetchPages(taskPath(listId), { maxResults: 100, showCompleted: true, showHidden: true }),
        createTask: (listId, title, due) => request(taskPath(listId), 'POST', {
            title,
            ...(due && { due: `${due}T00:00:00.000Z` })
        }),
        updateTask: (listId, taskId, changes) => request(taskPath(listId, taskId), 'PATCH', changes),
        toggleTask: (listId, task) => request(taskPath(listId, task.id), 'PATCH', {
            status: task.status === 'completed' ? 'needsAction' : 'completed'
        }),
        deleteTask: (listId, taskId) => request(taskPath(listId, taskId), 'DELETE'),
        selectList: (taskListId) => save({
            [keys.settings]: { taskListId }
        }),
        cacheTasks: (listId, tasks, lists) => save({ [keys.cache]: { listId, tasks, lists } })
    };
})();
