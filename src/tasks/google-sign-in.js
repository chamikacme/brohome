// Dashboard side of the same-browser approval handoff.
const googleSignIn = (() => {
    const { storageKey, messageType } = googleTasks.signIn;

    function waitForApproval(state) {
        return new Promise((resolve, reject) => {
            const timeout = setTimeout(() => {
                finish(new Error('Google approval timed out. Try again.'));
            }, 5 * 60 * 1000);

            function finish(error, callback) {
                clearTimeout(timeout);
                chrome.storage.onChanged.removeListener(onChange);
                if (error) reject(error);
                else resolve(callback);
            }

            function check(attempt) {
                if (!attempt) return;
                if (attempt.state !== state) finish(new Error('This Google sign-in attempt was replaced.'));
                else if (attempt.error) finish(new Error(attempt.error));
                else if (attempt.callback) finish(null, attempt.callback);
            }

            function onChange(changes, area) {
                if (area === 'session' && changes[storageKey]) check(changes[storageKey].newValue);
            }

            chrome.storage.onChanged.addListener(onChange);
            chrome.storage.session.get(storageKey).then(items => check(items[storageKey]), finish);
        });
    }

    async function clearApproval(state) {
        const tabId = await googleTasks.withLock(async () => {
            const { [storageKey]: attempt } = await chrome.storage.session.get(storageKey);
            if (attempt?.state !== state) return;
            await chrome.storage.session.remove(storageKey);
            return attempt.tabId;
        });
        if (tabId !== undefined) await chrome.tabs.remove(tabId).catch(() => {});
    }

    async function approve(state) {
        const reply = await chrome.runtime.sendMessage({ type: messageType, state });
        if (!reply?.ok) {
            throw new Error(reply?.error || 'BroHome’s sign-in worker did not respond. Reload the extension and open a fresh new tab.');
        }
        return waitForApproval(state);
    }

    return { approve, clear: clearApproval };
})();
