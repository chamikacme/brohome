(() => {
    const { auth: authKey } = googleTasks.keys;
    const { cache: cacheKey, pins: pinsKey, sync: syncKey } = googleTasks.notesKeys;
    const rows = document.getElementById('notesRows');
    const showMore = document.getElementById('notesShowMore');
    const initialNoteLimit = 4;
    let showAllNotes = false;
    let queuedDeletes = [];
    const status = document.getElementById('notesStatus');
    const add = document.getElementById('notesNew');
    const connect = document.getElementById('notesConnect');
    const sync = document.getElementById('notesSync');
    const searchToggle = document.getElementById('notesSearchToggle');
    const search = document.getElementById('notesSearch');
    const count = document.getElementById('notesCount');
    const toggle = document.getElementById('notesToggle');
    const body = document.getElementById('notesBody');
    const panel = document.getElementById('googleNotesPanel');
    const dialog = document.getElementById('notePreviewDialog');
    const previewTitle = document.getElementById('notePreviewTitle');
    const previewStatus = document.getElementById('notePreviewStatus');
    const previewContent = document.getElementById('notePreviewContent');
    const previewEdit = document.getElementById('notePreviewEdit');
    const previewMenu = document.getElementById('notePreviewMenu');
    let pinned = new Set();
    let pinBusy = false;
    let activePreview;
    let previewEditor;
    let rendererReady;
    let visibilityPreference;
    let listModePreference = 'collapse';
    const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
    const shortDateFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
    let auth;
    let notes;
    let message = '';
    let refreshing = false;
    let syncStatus;
    const updateSyncStatus = createSyncStatus(document.getElementById('notesSyncStatus'));
    let refreshAgain = false;

    function openEditor(id) {
        const url = new URL(chrome.runtime.getURL('src/notes/note-editor.html'));
        if (id) url.searchParams.set('id', id);
        location.assign(url.href);
    }

    function loadPreviewRenderer() {
        rendererReady ??= new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = chrome.runtime.getURL('vendor/note-rich-editor.bundle.js');
            script.onload = resolve;
            script.onerror = () => {
                script.remove();
                reject(new Error('Could not load the Markdown renderer.'));
            };
            document.head.append(script);
        }).catch(error => {
            rendererReady = undefined;
            throw error;
        });
        return rendererReady;
    }

    async function showPreview(note) {
        const request = { id: note.id, connectionId: auth?.connectionId, name: note.name };
        activePreview = request;
        BroHomeRowMenu.close();
        previewTitle.textContent = note.name;
        previewStatus.textContent = 'Loading note…';
        previewContent.hidden = true;
        previewEdit.disabled = false;
        updatePreviewMenu();
        dialog.showModal();

        const current = () => dialog.open && activePreview === request;
        const display = (snapshot) => {
            previewEditor ??= BroHomeRichText.createEditor(previewContent, () => {}, () => {});
            previewEditor.view.dom.setAttribute('aria-readonly', 'true');
            previewEditor.commands.setContent(snapshot.content, { contentType: 'markdown', emitUpdate: false });
            previewTitle.textContent = snapshot.name;
            previewContent.hidden = !snapshot.content.trim();
        };
        try {
            await loadPreviewRenderer();
            if (!current()) return;
            const cached = await googleDriveNotes.getCached(request.id, request.connectionId);
            if (!current()) return;
            if (cached) {
                display(cached);
                previewStatus.textContent = 'Checking for updates…';
            }
            const latest = await googleDriveNotes.get(request.id, request.connectionId);
            if (!current()) return;
            display(latest);
            previewStatus.textContent = previewContent.hidden ? 'This note is empty.' : '';
        } catch (error) {
            if (!current()) return;
            if (error.status === 404) {
                previewContent.hidden = true;
                previewEdit.disabled = true;
                updatePreviewMenu();
            }
            previewStatus.textContent = previewContent.hidden ? error.message : 'Showing the cached note. ' + error.message;
        }
    }

    document.getElementById('notePreviewClose').addEventListener('click', () => dialog.close());
    previewEdit.addEventListener('click', () => openEditor(activePreview.id));

    function updatePreviewMenu() {
        previewMenu.disabled = pinBusy || previewEdit.disabled;
        previewMenu.dataset.pinned = String(pinned.has(activePreview?.id));
    }

    async function togglePin(id, connectionId) {
        if (pinBusy) return;
        pinBusy = true;
        updatePreviewMenu();
        try {
            await googleTasks.withLock(async () => {
                const stored = await chrome.storage.local.get([authKey, pinsKey]);
                const currentAuth = stored[authKey];
                if (!googleTasks.hasDriveScope(currentAuth) || connectionId !== currentAuth.connectionId) {
                    throw new Error('The Google connection changed.');
                }
                const ids = new Set(stored[pinsKey] || []);
                if (ids.has(id)) ids.delete(id);
                else ids.add(id);
                await chrome.storage.local.set({ [pinsKey]: [...ids] });
            });
        } catch (error) {
            if (activePreview?.id === id) previewStatus.textContent = error.message;
            else status.textContent = error.message;
        } finally {
            pinBusy = false;
            updatePreviewMenu();
        }
    }

    async function deleteNote(note, connectionId, fromPreview = false) {
        try {
            await deferredDeletions.enqueue({
                kind: 'note', id: note.id, title: note.name, connectionId
            });
            if (fromPreview && dialog.open && activePreview?.id === note.id) dialog.close();
        } catch (error) {
            if (fromPreview && activePreview?.id === note.id) previewStatus.textContent = error.message;
            else status.textContent = error.message;
        }
    }

    previewMenu.addEventListener('click', () => {
        const note = activePreview;
        if (!note || previewMenu.disabled) return;
        BroHomeRowMenu.open(previewMenu, [
            {
                label: pinned.has(note.id) ? 'Unpin note' : 'Pin note',
                icon: '#icon-pin',
                action: () => togglePin(note.id, note.connectionId)
            },
            {
                label: 'Move to Trash',
                icon: '#icon-delete',
                danger: true,
                action: () => deleteNote(note, note.connectionId, true)
            }
        ], 'Note actions', dialog);
    });

    dialog.addEventListener('close', () => {
        BroHomeRowMenu.close();
        if (dialog.open || !activePreview) return;
        const { id } = activePreview;
        activePreview = undefined;
        previewEditor?.destroy();
        previewEditor = undefined;
        const trigger = [...rows.querySelectorAll('.note-preview-action')].find(button => button.dataset.note === id);
        (trigger || add).focus();
    });

    function setSearchOpen(open) {
        search.hidden = !open;
        const label = open ? 'Close note search' : 'Search notes';
        searchToggle.setAttribute('aria-expanded', String(open));
        searchToggle.setAttribute('aria-label', label);
        searchToggle.title = label;
        if (!open) search.value = '';
    }

    function render() {
        BroHomeRowMenu.close();
        const authorized = googleTasks.hasDriveScope(auth);
        add.hidden = !authorized;
        connect.hidden = authorized;
        sync.hidden = !authorized;
        searchToggle.hidden = !authorized;
        if (!authorized && !search.hidden) setSearchOpen(false);
        sync.disabled = refreshing;
        sync.toggleAttribute('data-syncing', refreshing);
        updateSyncStatus(syncStatus, refreshing, authorized);
        const terms = search.value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
        const pendingIds = new Set(queuedDeletes.filter(entry => !entry.error && entry.kind === 'note' &&
            entry.connectionId === (auth?.connectionId ?? null)).map(entry => entry.id));
        const available = (notes || []).filter(note => !pendingIds.has(note.id));
        const matching = terms.length ? available.filter(note => {
            const text = [note.name, note.description].join(' ').toLocaleLowerCase();
            return terms.every(term => text.includes(term));
        }) : available;
        count.textContent = authorized && notes ? String(matching.length) : '';
        status.textContent = !authorized
            ? 'Connect Google Drive to view and save notes.'
            : message || (refreshing || (!notes && syncStatus?.error) ? ''
                : terms.length && !matching.length ? 'No matching notes.'
                : available.length ? '' : 'No notes yet.');

        const noteCount = available.length;
        const moreCount = noteCount - initialNoteLimit;
        const showAll = listModePreference === 'all' || showAllNotes;
        if (moreCount <= 0 || !authorized) showAllNotes = false;
        showMore.hidden = !authorized || terms.length > 0 || listModePreference === 'all' || moreCount <= 0;
        showMore.textContent = showAllNotes ? 'Show fewer notes' : `Show ${moreCount} more`;
        showMore.setAttribute('aria-expanded', String(showAllNotes));

        const focused = rows.contains(document.activeElement) ? document.activeElement : null;
        rows.replaceChildren();
        if (!authorized) return;
        const ordered = [...matching].sort((a, b) => Number(pinned.has(b.id)) - Number(pinned.has(a.id)));
        const visibleNotes = showAll || terms.length ? ordered : ordered.slice(0, initialNoteLimit);
        const today = new Date().toDateString();
        for (const note of visibleNotes || []) {
            const row = document.createElement('li');
            const open = document.createElement('button');
            open.type = 'button';
            open.className = 'note-open';
            const title = document.createElement('span');
            title.className = 'note-title';
            if (pinned.has(note.id)) {
                title.innerHTML = '<svg class="action-icon note-pin-indicator" role="img" aria-label="Pinned"><use href="#icon-pin"/></svg>';
            }
            title.append(document.createTextNode(note.name));
            open.append(title);
            if (note.description) {
                const preview = document.createElement('span');
                preview.className = 'note-preview';
                preview.textContent = note.description;
                open.append(preview);
            }
            if (Number.isFinite(Date.parse(note.modifiedTime))) {
                const time = document.createElement('time');
                time.dateTime = note.modifiedTime;
                const modified = new Date(note.modifiedTime);
                time.textContent = modified.toDateString() === today ? 'Today' : shortDateFormat.format(modified);
                time.title = dateFormat.format(modified);
                open.append(time);
            }
            open.dataset.note = note.id;
            open.addEventListener('click', () => openEditor(note.id));
            const previewButton = document.createElement('button');
            previewButton.type = 'button';
            previewButton.className = 'action-btn control-icon note-preview-action';
            previewButton.dataset.note = note.id;
            previewButton.title = 'Preview note';
            previewButton.setAttribute('aria-label', 'Preview ' + note.name);
            previewButton.setAttribute('aria-haspopup', 'dialog');
            previewButton.innerHTML = '<svg class="action-icon" aria-hidden="true"><use href="#icon-preview"/></svg>';
            previewButton.addEventListener('click', () => showPreview(note));

            const menu = document.createElement('button');
            menu.type = 'button';
            menu.className = 'action-btn control-icon note-menu-btn';
            menu.dataset.note = note.id;
            menu.title = 'More actions';
            menu.setAttribute('aria-label', 'More actions for ' + note.name);
            menu.setAttribute('aria-haspopup', 'menu');
            menu.setAttribute('aria-expanded', 'false');
            menu.innerHTML = '<svg class="action-icon" aria-hidden="true"><use href="#icon-more"/></svg>';
            menu.addEventListener('click', () => BroHomeRowMenu.open(menu, [
                {
                    label: pinned.has(note.id) ? 'Unpin note' : 'Pin note',
                    icon: '#icon-pin',
                    disabled: pinBusy,
                    action: () => togglePin(note.id, auth?.connectionId)
                },
                {
                    label: 'Move to Trash',
                    icon: '#icon-delete',
                    danger: true,
                    action: () => deleteNote(note, auth?.connectionId)
                }
            ], 'Actions for ' + note.name));
            row.append(open, previewButton, menu);
            rows.append(row);
        }
        if (focused) {
            const replacement = [...rows.querySelectorAll('button')].find((button) =>
                button.dataset.note === focused.dataset.note && button.className === focused.className);
            (replacement || add).focus();
        }
    }

    async function refresh() {
        if (!googleTasks.hasDriveScope(auth)) return;
        if (refreshing) {
            refreshAgain = true;
            return;
        }
        refreshing = true;
        message = '';
        render();
        const connectionId = auth.connectionId;
        try {
            await googleDriveNotes.sync();
        } catch (error) {
            if (auth?.connectionId === connectionId && !syncStatus?.error) {
                syncStatus = { ...syncStatus, error: error.message };
            }
        } finally {
            refreshing = false;
            render();
            if (refreshAgain) {
                refreshAgain = false;
                void refresh();
            }
        }
    }

    showMore.addEventListener('click', () => {
        showAllNotes = !showAllNotes;
        if (!showAllNotes) rows.scrollTop = 0;
        render();
    });
    searchToggle.addEventListener('click', () => {
        const open = search.hidden;
        setSearchOpen(open);
        render();
        if (open) search.focus();
    });
    search.addEventListener('input', () => {
        rows.scrollTop = 0;
        render();
    });
    search.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        setSearchOpen(false);
        render();
        searchToggle.focus();
    });
    add.addEventListener('click', () => openEditor());
    sync.addEventListener('click', () => {
        if (!refreshing) void refresh();
    });
    function setPanelOpen(expanded) {
        const label = expanded ? 'Collapse Notes panel' : 'Expand Notes panel';
        body.hidden = !expanded;
        if (!expanded && !search.hidden) {
            setSearchOpen(false);
            render();
        }
        toggle.setAttribute('aria-expanded', String(expanded));
        toggle.setAttribute('aria-label', label);
        toggle.title = label;
    }

    function applyNotesVisibility({ notesVisibility, notesListMode }) {
        if (visibilityPreference !== notesVisibility) {
            visibilityPreference = notesVisibility;
            panel.hidden = notesVisibility === 'hidden';
            setPanelOpen(notesVisibility === 'visible');
        }
        if (listModePreference !== notesListMode) {
            listModePreference = notesListMode || 'collapse';
            showAllNotes = listModePreference === 'all';
        }
    }

    toggle.addEventListener('click', () => setPanelOpen(body.hidden));
    document.addEventListener('dashboard-preferences-change', ({ detail }) => {
        applyNotesVisibility(detail);
        render();
    });
    void dashboardPreferencesReady.then(applyNotesVisibility);

    connect.addEventListener('click', async () => {
        await openModal('connectionsTab');
        document.getElementById('googleTasksSetupToggle').focus();
    });
    deferredDeletions.observe(entries => {
        queuedDeletes = entries;
        render();
    });

    async function initialize() {
        const stored = await chrome.storage.local.get([authKey, cacheKey, pinsKey, syncKey]);
        auth = stored[authKey];
        notes = stored[cacheKey];
        syncStatus = stored[syncKey];
        pinned = new Set(stored[pinsKey] || []);
        chrome.storage.onChanged.addListener((changes, area) => {
            if (area !== 'local' || !(changes[authKey] || changes[cacheKey] || changes[pinsKey] || changes[syncKey])) return;
            const previousAuth = auth;
            if (changes[authKey]) auth = changes[authKey].newValue;
            if (changes[cacheKey]) notes = changes[cacheKey].newValue;
            if (changes[syncKey]) syncStatus = changes[syncKey].newValue;
            if (changes[pinsKey]) {
                pinned = new Set(changes[pinsKey].newValue || []);
                updatePreviewMenu();
            }
            if (auth?.connectionId !== previousAuth?.connectionId) message = '';
            if (dialog.open && (!googleTasks.hasDriveScope(auth) || auth.connectionId !== activePreview?.connectionId)) dialog.close();
            render();
            if (!googleTasks.hasDriveScope(previousAuth) || auth?.connectionId !== previousAuth?.connectionId) {
                void refresh();
            }
        });
        void refresh();
        render();
    }
    initialize().catch((error) => { status.textContent = error.message; });
})();
