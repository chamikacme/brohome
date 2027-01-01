const list = document.getElementById('bookmarks');
const navigation = document.getElementById('collectionNavigation');
const libraryTitle = document.getElementById('libraryTitle');
const allCollections = Symbol('all collections');
const unsortedCollection = Symbol('unsorted');
let activeCollection = allCollections;
let libraryLoaded = false;
const search = document.getElementById('search');
const summary = document.getElementById('summary');
const statusText = document.getElementById('status');
const sync = document.getElementById('sync');
const editor = document.getElementById('editor');
const deleteDialog = document.getElementById('deleteDialog');
const confirmDelete = document.getElementById('confirmDelete');
const cancelDelete = document.getElementById('cancelDelete');
const deleteStatus = document.getElementById('deleteStatus');
let deletingId;
const form = document.getElementById('bookmarkForm');
const fields = form.querySelector('fieldset');
const editStatus = document.getElementById('editStatus');
const save = document.getElementById('save');
const cancel = document.getElementById('cancel');
let connectionId;
let library;
let editingId;
let editButton;

function status(element, message, error = false) {
    element.textContent = message;
    element.dataset.error = String(error);
}

function openEditor(item, button) {
    editingId = item._id;
    editButton = button;
    const { title, link, tags, collectionId, excerpt } = form.elements;
    title.value = item.title || item.link;
    link.value = item.link;
    tags.value = (item.tags ?? []).join(', ');
    collectionId.replaceChildren(new Option('Unsorted', ''));
    for (const collection of library.collections) {
        collectionId.add(new Option(collection.title, collection._id));
    }
    collectionId.value = String(item.collection?.$id ?? item.collectionId ?? '');
    if (collectionId.selectedIndex === -1) collectionId.value = '';
    excerpt.value = item.excerpt ?? '';
    status(editStatus, '');
    editor.showModal();
}

function getCollections() {
    return new Map((library?.collections ?? []).map(collection => [String(collection._id), collection.title]));
}

function getCollectionId(item, collections) {
    const id = String(item.collection?.$id ?? item.collectionId);
    return collections.has(id) ? id : unsortedCollection;
}

function renderNavigation() {
    const collections = getCollections();
    const items = library?.items ?? [];
    const counts = new Map();
    for (const item of items) {
        const id = getCollectionId(item, collections);
        counts.set(id, (counts.get(id) ?? 0) + 1);
    }

    const options = new Map([[allCollections, 'All bookmarks'], ...collections, [unsortedCollection, 'Unsorted']]);
    if (!options.has(activeCollection)) activeCollection = allCollections;
    const fragment = document.createDocumentFragment();
    for (const [id, name] of options) {
        const button = document.createElement('button');
        button.type = 'button';
        button.setAttribute('aria-pressed', String(id === activeCollection));
        const label = document.createElement('span');
        label.textContent = name;
        const count = document.createElement('span');
        count.textContent = id === allCollections ? items.length : counts.get(id) ?? 0;
        button.append(label, count);
        button.addEventListener('click', () => {
            activeCollection = id;
            for (const option of navigation.children) option.setAttribute('aria-pressed', String(option === button));
            render();
        });
        fragment.append(button);
    }
    navigation.replaceChildren(fragment);
}

function render() {
    const query = search.value.trim().toLowerCase();
    const collections = getCollections();
    const items = library?.items ?? [];
    const groups = new Map([...collections, [unsortedCollection, 'Unsorted']]
        .map(([id, title]) => [id, { title, rows: [] }]));
    libraryTitle.textContent = groups.get(activeCollection)?.title ?? 'Bookmarks';
    let matches = 0;
    let total = 0;
    for (const item of items) {
        const id = getCollectionId(item, collections);
        if (activeCollection !== allCollections && activeCollection !== id) continue;
        total++;
        const group = groups.get(id);
        const tags = item.tags ?? [];
        if (![item.title, item.link, tags.join(' '), group.title, item.excerpt].join(' ').toLowerCase().includes(query)) continue;
        matches++;

        const row = document.createElement('li');
        row.className = 'bookmark-row';
        const marker = document.createElement('span');
        marker.className = 'bookmark-marker';
        marker.setAttribute('aria-hidden', 'true');
        marker.textContent = (item.domain || item.title || item.link).slice(0, 1).toUpperCase();
        const details = document.createElement('div');
        details.className = 'bookmark-link';
        const safeLink = /^https?:\/\//i.test(item.link);
        const title = document.createElement(safeLink ? 'a' : 'span');
        title.textContent = item.title || item.link;
        if (safeLink) {
            title.href = item.link;
            title.target = '_blank';
            title.rel = 'noopener noreferrer';
        }
        const metadata = document.createElement('p');
        metadata.className = 'bookmark-details';
        metadata.textContent = item.link;
        metadata.title = item.link;
        details.append(title, metadata);

        const tagList = document.createElement('div');
        tagList.className = 'bookmark-tags';
        for (const tag of tags.slice(0, 3)) {
            const chip = document.createElement('span');
            chip.textContent = tag;
            tagList.append(chip);
        }
        if (tags.length > 3) {
            const extra = document.createElement('span');
            extra.textContent = '+' + (tags.length - 3);
            tagList.append(extra);
        }
        tagList.title = tags.join(', ');

        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'bookmark-edit';
        button.textContent = 'Edit';
        button.setAttribute('aria-label', 'Edit ' + title.textContent);
        button.addEventListener('click', () => openEditor(item, button));
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'bookmark-edit bookmark-remove';
        remove.textContent = 'Delete';
        remove.setAttribute('aria-label', 'Delete ' + title.textContent);
        remove.addEventListener('click', () => {
            deletingId = item._id;
            document.getElementById('deleteDescription').textContent =
                '“' + title.textContent + '” will be removed from your Google Drive bookmark library.';
            status(deleteStatus, '');
            deleteDialog.showModal();
        });
        const actions = document.createElement('div');
        actions.className = 'library-row-actions';
        actions.append(button, remove);
        row.append(marker, details, tagList, actions);
        group.rows.push(row);
    }

    const fragment = document.createDocumentFragment();
    for (const { title, rows } of groups.values()) {
        if (!rows.length) continue;
        const section = document.createElement('section');
        section.className = 'bookmark-collection';
        const heading = document.createElement('h2');
        heading.textContent = title;
        const count = document.createElement('span');
        count.className = 'bookmark-collection-count';
        count.textContent = rows.length;
        count.setAttribute('aria-label', rows.length + (rows.length === 1 ? ' bookmark' : ' bookmarks'));
        heading.append(' ', count);

        const collectionList = document.createElement('ul');
        for (const row of rows) collectionList.append(row);
        if (activeCollection === allCollections) section.append(heading);
        section.append(collectionList);
        fragment.append(section);
    }
    if (!matches && libraryLoaded) {
        const empty = document.createElement('p');
        empty.className = 'library-empty';
        empty.textContent = query ? 'No bookmarks match your search.' : 'No bookmarks in this view.';
        fragment.append(empty);
    }
    list.replaceChildren(fragment);
    const count = total + (total === 1 ? ' bookmark' : ' bookmarks');
    summary.textContent = query ? matches + ' of ' + count : count;
    summary.hidden = !libraryLoaded;
}

async function refresh() {
    const requestedConnection = connectionId;
    sync.disabled = true;
    sync.setAttribute('aria-busy', 'true');
    status(statusText, 'Syncing with Google Drive…');
    try {
        const entry = await googleDriveBookmarks.sync(true);
        if (requestedConnection !== connectionId) return;
        if (!entry || entry.connectionId !== connectionId) {
            library = null;
            libraryLoaded = false;
            renderNavigation();
            render();
            throw new Error('The Google connection changed. Reload this page.');
        }
        library = entry.library;
        libraryLoaded = true;
        renderNavigation();
        render();
        status(statusText, '');
    } catch (error) {
        if (requestedConnection === connectionId) status(statusText, error.message, true);
    } finally {
        sync.disabled = !connectionId;
        sync.removeAttribute('aria-busy');
        if (connectionId && requestedConnection !== connectionId) void refresh();
    }
}

async function readCache() {
    const authKey = googleTasks.keys.auth;
    const cacheKey = googleDriveBookmarks.cacheKey;
    const stored = await chrome.storage.local.get([authKey, cacheKey, 'glass_theme']);
    document.documentElement.dataset.theme = stored.glass_theme === 'light' ? 'light' : 'dark';
    const auth = stored[authKey];
    const connected = googleTasks.hasDriveScope(auth);
    connectionId = connected ? auth.connectionId : undefined;
    const cache = stored[cacheKey];
    libraryLoaded = connected && cache?.connectionId === connectionId;
    library = libraryLoaded ? cache.library : null;
    if (!sync.hasAttribute('aria-busy')) sync.disabled = !connected;
    renderNavigation();
    render();
    if (!connected) status(statusText, 'Connect Google Drive in BroHome Settings to manage bookmarks.', true);
    return connected;
}

async function init() {
    if (await readCache()) await refresh();
}

chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    const authChange = changes[googleTasks.keys.auth];
    const { oldValue, newValue } = authChange ?? {};
    const connectionChanged = oldValue?.connectionId !== newValue?.connectionId ||
        googleTasks.hasDriveScope(oldValue) !== googleTasks.hasDriveScope(newValue);
    if (!connectionChanged && !changes[googleDriveBookmarks.cacheKey] && !changes.glass_theme) return;
    if (connectionChanged) {
        editor.close();
        deleteDialog.close();
        status(statusText, '');
    }
    void readCache().then(connected => {
        if (connected && connectionChanged && !sync.hasAttribute('aria-busy')) return refresh();
    }).catch(error => status(statusText, error.message, true));
});

search.addEventListener('input', render);
sync.addEventListener('click', refresh);
cancel.addEventListener('click', () => editor.close());
editor.addEventListener('cancel', event => {
    if (save.disabled) event.preventDefault();
});
editor.addEventListener('close', () => {
    if (editButton?.isConnected) editButton.focus();
    else search.focus();
});

form.addEventListener('submit', async event => {
    event.preventDefault();
    const input = { ...Object.fromEntries(new FormData(form)), id: editingId };
    fields.disabled = save.disabled = cancel.disabled = true;
    status(editStatus, 'Saving…');
    try {
        const entry = await googleDriveBookmarks.updateBookmark(input, connectionId);
        library = entry.library;
        libraryLoaded = true;
        renderNavigation();
        render();
        editor.close();
        status(statusText, 'Bookmark saved.');
    } catch (error) {
        status(editStatus, error.status === 412 ? 'The library changed while saving. Try again.' : error.message, true);
    } finally {
        fields.disabled = save.disabled = cancel.disabled = false;
    }
});

cancelDelete.addEventListener('click', () => deleteDialog.close());
deleteDialog.addEventListener('cancel', event => {
    if (confirmDelete.disabled) event.preventDefault();
});

document.getElementById('deleteForm').addEventListener('submit', async event => {
    event.preventDefault();
    confirmDelete.disabled = cancelDelete.disabled = true;
    status(deleteStatus, 'Deleting…');
    try {
        const entry = await googleDriveBookmarks.deleteBookmark(deletingId, connectionId);
        library = entry.library;
        renderNavigation();
        render();
        deleteDialog.close();
        search.focus();
        status(statusText, 'Bookmark deleted.');
    } catch (error) {
        status(deleteStatus, error.status === 412 ? 'The library changed while deleting. Try again.' : error.message, true);
    } finally {
        confirmDelete.disabled = cancelDelete.disabled = false;
    }
});

void init().catch(error => status(statusText, error.message, true));
