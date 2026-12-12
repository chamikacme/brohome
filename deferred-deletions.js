// The dashboard and service worker share this queue. The Google request starts after the Undo window.
const deferredDeletions = (() => {
    const key = 'brohome_deferred_deletions';
    const undoWindow = 8000;
    const withLock = (operation) => navigator.locks.request('brohome-deferred-deletions', operation);

    async function read() {
        const stored = await chrome.storage.local.get(key);
        return stored[key] || [];
    }

    async function change(update) {
        return withLock(async () => {
            const next = update(await read());
            if (next) await chrome.storage.local.set({ [key]: next });
        });
    }

    function enqueue(item) {
        item = { ...item, connectionId: item.connectionId ?? null };
        return change(entries => {
            const duplicate = entries.some(entry => !entry.error && entry.kind === item.kind &&
                entry.id === item.id && entry.listId === item.listId && entry.connectionId === item.connectionId);
            if (duplicate) return;
            return [...entries, { ...item, key: crypto.randomUUID(), deadline: Date.now() + undoWindow }];
        });
    }

    function dismiss(key) {
        return change(entries => entries.filter(entry => entry.key !== key ||
            (!entry.error && (entry.committing || entry.deadline <= Date.now()))));
    }

    function observe(listener) {
        let changed = false;
        chrome.storage.onChanged.addListener((changes, area) => {
            if (area !== 'local' || !changes[key]) return;
            changed = true;
            listener(changes[key].newValue || []);
        });
        read().then(entries => { if (!changed) listener(entries); }).catch(console.warn);
    }

    return { key, read, change, enqueue, dismiss, observe };
})();
