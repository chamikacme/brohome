// Persist the handoff for the lifetime of the browser, including worker restarts.
const { storageKey: googleSignInKey, messageType: googleSignInMessage } = googleTasks.signIn;
const googleNavigation = chrome.webNavigation;
const googleRequests = chrome.webRequest?.onBeforeRequest;
const googleLoopback = url => url.protocol === 'http:' &&
    ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);

async function reportGoogleApproval(tabId, url) {
    const { [googleSignInKey]: attempt } = await chrome.storage.session.get(googleSignInKey);
    if (!attempt || attempt.tabId !== tabId || attempt.callback || attempt.error) return;
    const callback = URL.parse(url);
    const redirect = new URL(attempt.redirectUri);
    if (callback?.origin !== redirect.origin || callback.pathname !== redirect.pathname ||
        callback.searchParams.get('state') !== attempt.state) return;
    await chrome.storage.session.set({ [googleSignInKey]: { ...attempt, callback: url } });
}

function onGoogleNavigation({ tabId, frameId, url }) {
    if (frameId === 0 && url.includes('state=')) {
        void googleTasks.withLock(() => reportGoogleApproval(tabId, url)).catch(console.warn);
    }
}

googleNavigation?.onBeforeNavigate.addListener(onGoogleNavigation);
googleNavigation?.onCommitted.addListener(onGoogleNavigation);
googleNavigation?.onErrorOccurred.addListener(onGoogleNavigation);
googleRequests?.addListener(onGoogleNavigation, {
    types: ['main_frame'],
    urls: ['http://127.0.0.1/*', 'http://localhost/*', 'http://[::1]/*']
});

async function cancelGoogleApproval(tabId) {
    const { [googleSignInKey]: attempt } = await chrome.storage.session.get(googleSignInKey);
    if (attempt?.tabId !== tabId || attempt.callback) return;
    await chrome.storage.session.set({
        [googleSignInKey]: { ...attempt, error: 'Google sign-in was canceled.' }
    });
}

chrome.tabs.onRemoved.addListener(tabId => {
    void googleTasks.withLock(() => cancelGoogleApproval(tabId)).catch(console.warn);
});

async function startGoogleApproval(state) {
    const { pending } = await googleTasks.read();
    if (!pending?.sameBrowser || pending.state !== state) {
        throw new Error('This Google sign-in attempt was replaced. Start sign-in again.');
    }
    if (!googleNavigation && !(googleLoopback(new URL(pending.redirectUri)) && googleRequests)) {
        throw new Error('Google sign-in needs updated extension permissions. Reload BroHome from the browser’s extensions page.');
    }

    const tab = await chrome.tabs.create({ url: 'about:blank', active: true });
    try {
        const { [googleSignInKey]: previous } = await chrome.storage.session.get(googleSignInKey);
        await chrome.storage.session.set({
            [googleSignInKey]: { state, tabId: tab.id, redirectUri: pending.redirectUri }
        });
        if (previous) await chrome.tabs.remove(previous.tabId).catch(() => {});
        await chrome.tabs.update(tab.id, { url: googleTasks.authorizationUrl(pending) });
        return { ok: true };
    } catch (error) {
        await chrome.tabs.remove(tab.id).catch(() => {});
        throw error;
    }
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (message?.type !== googleSignInMessage || sender.id !== chrome.runtime.id) return;
    googleTasks.withLock(() => startGoogleApproval(message.state))
        .then(respond, error => respond({ error: error.message }));
    return true;
});
