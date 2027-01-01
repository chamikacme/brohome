const { cache: cacheKey, pins: pinsKey } = googleTasks.notesKeys;
const authKey = googleTasks.keys.auth;
const search = document.getElementById('search');
const list = document.getElementById('notesList');
const sync = document.getElementById('sync');
const statusText = document.getElementById('status');
const showAll = document.getElementById('showAll');
const showPinned = document.getElementById('showPinned');
const newNote = document.getElementById('newNote');
const emptyState = document.getElementById('emptyState');
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
let notes = null;
let pinned = new Set();
let pinnedOnly = false;
let connected = false;
let syncing = false;

function status(message, error = false) {
    statusText.textContent = message;
    statusText.dataset.error = String(error);
}

function noteRow(note) {
    const row = document.createElement('li');
    row.className = 'bookmark-row';
    const title = note.name || 'Untitled note';
    const editor = 'note-editor.html?' + new URLSearchParams({ from: 'library', id: note.id });
    const marker = document.createElement('span');
    marker.className = 'bookmark-marker';
    if (pinned.has(note.id)) {
        marker.textContent = '\u25C6';
        marker.setAttribute('role', 'img');
        marker.setAttribute('aria-label', 'Pinned');
    } else {
        marker.textContent = title.slice(0, 1).toUpperCase();
        marker.setAttribute('aria-hidden', 'true');
    }
    const details = document.createElement('div');
    details.className = 'bookmark-link';
    const link = document.createElement('a');
    link.href = editor;
    link.textContent = title;
    const preview = document.createElement('p');
    preview.className = 'bookmark-details';
    preview.textContent = note.description ?? '';
    details.append(link, preview);
    const date = document.createElement('time');
    if (note.modifiedTime && Number.isFinite(Date.parse(note.modifiedTime))) {
        date.dateTime = note.modifiedTime;
        date.textContent = dateFormat.format(new Date(note.modifiedTime));
    }
    const edit = document.createElement('a');
    edit.href = editor;
    edit.textContent = 'Edit';
    edit.className = 'bookmark-edit';
    edit.setAttribute('aria-label', 'Edit ' + title);
    row.append(marker, details, date, edit);
    return row;
}

function render() {
    const query = search.value.trim().toLocaleLowerCase();
    const all = notes ?? [];
    const starred = all.filter(note => pinned.has(note.id));
    const source = pinnedOnly ? starred : all;
    const matches = source.filter(note => [note.name, note.description].join(' ').toLocaleLowerCase().includes(query));
    document.getElementById('allCount').textContent = all.length;
    document.getElementById('pinnedCount').textContent = starred.length;
    document.getElementById('libraryTitle').textContent = pinnedOnly ? 'Pinned notes' : 'Notes';
    const summary = document.getElementById('summary');
    summary.hidden = !notes;
    summary.textContent = query ? matches.length + ' of ' + source.length + ' notes'
        : source.length + (source.length === 1 ? ' note' : ' notes');

    const fragment = document.createDocumentFragment();
    for (const note of matches) fragment.append(noteRow(note));
    list.replaceChildren(fragment);
    list.hidden = !matches.length;
    emptyState.hidden = !notes || Boolean(matches.length);
    emptyState.textContent = query ? 'No notes match your search.'
        : pinnedOnly ? 'You have no pinned notes.' : 'You have no notes yet.';
}

async function readCache() {
    const stored = await chrome.storage.local.get([authKey, cacheKey, pinsKey, 'glass_theme']);
    document.documentElement.dataset.theme = stored.glass_theme === 'light' ? 'light' : 'dark';
    connected = googleTasks.hasDriveScope(stored[authKey]);
    notes = connected ? stored[cacheKey] ?? null : null;
    pinned = new Set(connected ? stored[pinsKey] ?? [] : []);
    sync.disabled = syncing || !connected;
    newNote.hidden = !connected;
    render();
}

async function refresh() {
    if (syncing || !connected) return;
    syncing = true;
    sync.disabled = true;
    sync.setAttribute('aria-busy', 'true');
    status('Syncing with Google Drive…');
    try {
        await googleDriveNotes.sync();
        await readCache();
        status(connected ? '' : 'Connect Google Drive in BroHome Settings to open your notes.');
    } catch (error) {
        status(error.message, true);
    } finally {
        syncing = false;
        sync.disabled = !connected;
        sync.removeAttribute('aria-busy');
    }
}

function selectPinned(value) {
    pinnedOnly = value;
    showPinned.setAttribute('aria-pressed', String(value));
    showAll.setAttribute('aria-pressed', String(!value));
    render();
}

search.addEventListener('input', render);
sync.addEventListener('click', refresh);
showAll.addEventListener('click', () => selectPinned(false));
showPinned.addEventListener('click', () => selectPinned(true));
chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || ![authKey, cacheKey, pinsKey, 'glass_theme'].some(key => changes[key])) return;
    void readCache().then(() => {
        if (!connected) status('Connect Google Drive in BroHome Settings to open your notes.');
        else if (changes[authKey] && !notes) void refresh();
    }).catch(error => status(error.message, true));
});

void readCache().then(() => {
    if (connected) return refresh();
    status('Connect Google Drive in BroHome Settings to open your notes.');
}).catch(error => status(error.message, true));
