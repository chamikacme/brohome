const form = document.getElementById('bookmarkForm');
const fields = document.getElementById('fields');
const save = document.getElementById('save');
const statusText = document.getElementById('status');
const tagsField = form.elements.tags;
const existingTags = document.getElementById('existingTags');
const bookmarkId = crypto.randomUUID();
let connectionId;

function showStatus(message, error = false) {
    statusText.textContent = message;
    statusText.dataset.error = String(error);
}

function tagKey(tag) {
    return tag.trim().replace(/^#/, '').trim().toLowerCase();
}

function updateTagButtons() {
    const selected = new Set(tagsField.value.split(',').map(tagKey));
    for (const button of existingTags.children) {
        const active = selected.has(tagKey(button.textContent));
        button.classList.toggle('active', active);
        button.setAttribute('aria-pressed', String(active));
    }
}

function renderExistingTags(items) {
    const tags = new Map();
    for (const item of items) {
        if (!Array.isArray(item.tags)) continue;
        for (const tag of item.tags) {
            if (typeof tag !== 'string') continue;
            const key = tagKey(tag);
            if (!key || tag.includes(',')) continue;
            const entry = tags.get(key);
            if (entry) entry.count++;
            else tags.set(key, { label: tag.trim().replace(/^#/, '').trim(), count: 1 });
        }
    }

    const sorted = [...tags.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
    for (const { label } of sorted) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'tag-chip';
        button.textContent = label;
        existingTags.append(button);
    }
    existingTags.hidden = !sorted.length;
    document.getElementById('tagHelp').textContent = sorted.length
        ? 'Separate new tags with commas, or select existing tags below.'
        : 'Separate tags with commas.';
    updateTagButtons();
}

existingTags.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button || fields.disabled) return;

    const label = button.textContent;
    const key = tagKey(label);
    const tags = tagsField.value.split(',').map(tag => tag.trim()).filter(Boolean);
    tagsField.value = tags.some(tag => tagKey(tag) === key)
        ? tags.filter(tag => tagKey(tag) !== key).join(', ')
        : [...tags, label].join(', ');
    updateTagButtons();
});

tagsField.addEventListener('input', updateTagButtons);

function renderLibrary(library) {
    renderExistingTags(library?.items ?? []);
    const collections = library?.collections ?? [];
    for (const collection of collections) {
        form.elements.collectionId.add(new Option(collection.title, collection._id));
    }
    document.getElementById('collectionField').hidden = !collections.length;
}

async function init() {
    const [[tab], { glass_theme: theme }, { auth }] = await Promise.all([
        chrome.tabs.query({ active: true, currentWindow: true }),
        chrome.storage.local.get('glass_theme'),
        googleTasks.read()
    ]);
    if (theme === 'light') document.documentElement.dataset.theme = theme;

    if (/^https?:\/\//i.test(tab?.url ?? '')) {
        form.elements.link.value = tab.url;
        form.elements.title.value = tab.title || new URL(tab.url).hostname;
    }

    if (!googleTasks.hasDriveScope(auth)) {
        document.getElementById('openDashboard').hidden = false;
        showStatus('Connect Google Drive in BroHome Settings to save bookmarks.', true);
        return;
    }

    connectionId = auth.connectionId;
    const { [googleDriveBookmarks.cacheKey]: cached } = await chrome.storage.local.get(googleDriveBookmarks.cacheKey);
    const hasCache = cached?.connectionId === connectionId;
    renderLibrary(hasCache ? cached.library : null);
    fields.disabled = false;
    save.disabled = false;

    if (!hasCache) {
        try {
            const entry = await googleDriveBookmarks.sync();
            if (entry?.connectionId === connectionId) renderLibrary(entry.library);
        } catch {
            // A failed suggestions lookup leaves the manual form available.
        }
    }
}

form.addEventListener('submit', async event => {
    event.preventDefault();
    const bookmark = { ...Object.fromEntries(new FormData(form)), id: bookmarkId };
    fields.disabled = true;
    save.disabled = true;
    save.textContent = 'Savingâ€¦';
    showStatus('');

    try {
        const result = await chrome.runtime.sendMessage({ type: 'brohome-add-bookmark', bookmark, connectionId });
        if (!result?.ok) throw new Error(result?.error || 'Reload BroHome and try again.');
        save.textContent = 'Saved';
        showStatus('Saved to Google Drive.');
    } catch (error) {
        fields.disabled = false;
        save.disabled = false;
        save.textContent = 'Save bookmark';
        showStatus(error.message, true);
    }
});

void init().catch(error => showStatus(error.message, true));
