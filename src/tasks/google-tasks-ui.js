// Shared Google connection settings and Tasks dashboard.
(() => {
    const element = (id) => document.getElementById(id);
    const panel = element('googleTasksPanel');
    const body = element('googleTasksBody');
    const panelToggle = element('googleTasksPanelToggle');
    const listSelect = element('googleTasksList');
    const rows = element('googleTasksRows');
    const showMore = element('googleTasksShowMore');
    const initialTaskLimit = 4;
    let showAllTasks = false;
    let queuedDeletes = [];
    const completed = element('googleTasksCompleted');
    const completedRows = element('googleTasksCompletedRows');
    const completedSummary = element('googleTasksCompletedSummary');
    const taskCount = element('googleTasksCount');
    const dueOptions = element('googleTasksDueOptions');
    const newTask = element('googleTasksNew');
    const form = element('googleTasksForm');
    const title = element('googleTasksTitle');
    const due = element('googleTasksDue');
    const submit = element('googleTasksSubmit');
    let editingTask;
    const clientId = element('googleTasksClientId');
    const secret = element('googleTasksSecret');
    const credentials = element('googleTasksCredentials');
    const redirect = element('googleTasksRedirect');
    const authUrl = element('googleTasksAuthUrl');
    const pasted = element('googleTasksPasted');
    const disconnect = element('googleTasksDisconnect');
    const setup = element('googleTasksSetup');
    const setupToggle = element('googleTasksSetupToggle');
    const connectionStatus = element('googleConnectionStatus');
    const panelStatus = element('googleTasksPanelStatus');
    const settingsStatus = element('googleTasksSettingsStatus');
    const syncButton = element('googleTasksSync');
    const updateSyncStatus = createSyncStatus(element('tasksSyncStatus'));
    let busy = false;
    let syncing = false;
    let rendered;
    let packagedClient;
    let visibilityPreference;
    let completedPreference;
    let listModePreference = 'collapse';

    function setPanelOpen(open) {
        body.hidden = !open;
        const label = open ? 'Collapse Tasks panel' : 'Expand Tasks panel';
        panelToggle.setAttribute('aria-expanded', String(open));
        panelToggle.setAttribute('aria-label', label);
        panelToggle.title = label;
    }

    function applyTaskDisplayPreferences(preferences) {
        if (visibilityPreference !== preferences.tasksVisibility) {
            visibilityPreference = preferences.tasksVisibility;
            setPanelOpen(visibilityPreference === 'visible');
        }
        if (completedPreference !== preferences.completedTasks) {
            completedPreference = preferences.completedTasks;
            completed.open = completedPreference === 'expanded';
        }
        if (listModePreference !== preferences.tasksListMode) {
            listModePreference = preferences.tasksListMode || 'collapse';
            showAllTasks = listModePreference === 'all';
        }
    }

    panelToggle.addEventListener('click', () => setPanelOpen(body.hidden));
    document.addEventListener('dashboard-preferences-change', ({ detail }) => {
        applyTaskDisplayPreferences(detail);
        if (rendered && !busy) render(rendered);
    });

    function setSetupOpen(open) {
        setup.hidden = !open;
        setupToggle.setAttribute('aria-expanded', String(open));
        setupToggle.textContent = open ? 'Cancel' : rendered?.auth ? 'Authorize Drive' : 'Connect';
    }

    setupToggle.addEventListener('click', () => {
        setSetupOpen(setup.hidden);
        if (!setup.hidden) (packagedClient ? element('googleTasksSignIn') : clientId).focus();
    });
    function render(snapshot, focus = document.activeElement) {
        BroHomeRowMenu.close();
        if (rendered?.listId !== snapshot.listId || !snapshot.auth ||
            rendered?.auth?.connectionId !== snapshot.auth?.connectionId) {
            showAllTasks = false;
            setComposerOpen(false, null, false);
        }
        rendered = snapshot;
        panel.hidden = !snapshot.auth || visibilityPreference === 'hidden';
        const connected = Boolean(snapshot.auth);
        disconnect.hidden = !connected;
        const needsDrive = connected && !googleTasks.hasDriveScope(snapshot.auth);
        setupToggle.hidden = connected && !needsDrive;
        setupToggle.textContent = !setup.hidden ? 'Cancel' : needsDrive ? 'Authorize Drive' : 'Connect';
        element('googleDriveUpgrade').hidden = !needsDrive;
        connectionStatus.textContent = connected ? 'Connected' : snapshot.pending ? 'Authorization pending' : 'Disconnected';
        connectionStatus.dataset.connected = String(connected);
        if (connected && !needsDrive && !setup.hidden) {
            setSetupOpen(false);
            if (setup.contains(focus) && document.getElementById('modalBackdrop').classList.contains('active')) {
                disconnect.focus();
            }
        }
        for (const control of document.querySelectorAll('[data-google-tasks-action]')) {
            control.disabled = busy;
        }
        title.disabled = due.disabled = busy;
        renderSyncButton();
        element('googleTasksCopy').disabled = !authUrl.value || busy;
        element('googleTasksConnect').disabled = !snapshot.pending || snapshot.pending.sameBrowser || busy;
        if (!snapshot.auth) {
            showMore.hidden = true;
            rows.replaceChildren();
            completedRows.replaceChildren();
            completed.hidden = true;
            return;
        }

        const taskId = focus?.dataset.taskId;
        const action = focus?.dataset.taskAction;
        const cached = snapshot.cache?.listId === snapshot.listId ? snapshot.cache : null;
        const lists = snapshot.cache?.lists || [];
        listSelect.replaceChildren(new Option('Default list', googleTasks.defaultList));
        for (const list of lists) listSelect.add(new Option(list.title, list.id));
        if (![...listSelect.options].some(option => option.value === snapshot.listId)) {
            listSelect.add(new Option('Selected list', snapshot.listId));
        }
        listSelect.value = snapshot.listId;

        const pendingIds = new Set(queuedDeletes.filter(entry => !entry.error && entry.kind === 'task' &&
            entry.listId === snapshot.listId && entry.connectionId === (snapshot.auth.connectionId ?? null)).map(entry => entry.id));
        const openTasks = [];
        const completedTasks = [];
        for (const task of cached?.tasks || []) {
            if (pendingIds.has(task.id)) continue;
            (task.status === 'completed' ? completedTasks : openTasks).push(task);
        }
        openTasks.sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
        completedTasks.sort((a, b) => (b.completed || '').localeCompare(a.completed || ''));
        taskCount.textContent = cached ? `${openTasks.length} open` : '';
        const moreCount = openTasks.length - initialTaskLimit;
        const showAll = listModePreference === 'all' || showAllTasks;
        if (moreCount <= 0) showAllTasks = false;
        showMore.hidden = listModePreference === 'all' || moreCount <= 0;
        showMore.disabled = busy;
        showMore.textContent = showAllTasks ? 'Show fewer tasks' : `Show ${moreCount} more`;
        showMore.setAttribute('aria-expanded', String(showAllTasks));
        const visibleTasks = showAll ? openTasks : openTasks.slice(0, initialTaskLimit);
        completedSummary.textContent = `Completed (${completedTasks.length})`;
        completed.hidden = completedTasks.length === 0 || completedPreference === 'hidden';

        const now = new Date();
        const today = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
        const openFragment = document.createDocumentFragment();
        const completedFragment = document.createDocumentFragment();
        let restoreFocus;
        for (const task of completed.hidden ? visibleTasks : [...visibleTasks, ...completedTasks]) {
            const row = document.createElement('li');
            const label = document.createElement('label');
            const checkbox = document.createElement('input');
            checkbox.type = 'checkbox';
            checkbox.checked = task.status === 'completed';
            checkbox.disabled = busy;
            checkbox.dataset.taskId = task.id;
            checkbox.dataset.taskAction = 'toggle';
            checkbox.addEventListener('change', () => mutate(
                snapshot.listId, () => googleTasks.toggleTask(snapshot.listId, task), task.id
            ));

            const content = document.createElement('span');
            content.className = 'google-tasks-task-content';
            const name = document.createElement('span');
            name.className = 'google-tasks-task-title';
            name.textContent = task.title || 'Untitled task';
            content.append(name);
            label.append(checkbox, content);
            row.append(label);

            if (task.due) {
                const date = document.createElement('time');
                date.dateTime = task.due.slice(0, 10);
                const formatted = new Date(task.due).toLocaleDateString(undefined, {
                    month: 'short', day: 'numeric', timeZone: 'UTC'
                });
                date.textContent = formatted;
                if (!checkbox.checked && date.dateTime <= today) {
                    date.className = 'google-tasks-urgent';
                    date.textContent = date.dateTime === today ? 'Today' : formatted;
                    date.title = date.dateTime === today ? 'Due today' : `Overdue since ${formatted}`;
                    date.setAttribute('aria-label', date.title);
                }
                content.append(date);
            }

            const removeTask = async () => {
                if (busy) return;
                try {
                    await deferredDeletions.enqueue({
                        kind: 'task', id: task.id, title: name.textContent,
                        listId: snapshot.listId, connectionId: snapshot.auth.connectionId
                    });
                } catch (error) {
                    panelStatus.textContent = error.message;
                }
            };

            const menu = document.createElement('button');
            menu.type = 'button';
            menu.className = 'action-btn control-icon task-menu-btn';
            menu.innerHTML = '<svg class="action-icon" aria-hidden="true"><use href="#icon-more"/></svg>';
            menu.setAttribute('aria-label', `More actions for ${name.textContent}`);
            menu.setAttribute('aria-haspopup', 'menu');
            menu.setAttribute('aria-expanded', 'false');
            menu.disabled = busy;
            menu.dataset.taskId = task.id;
            menu.dataset.taskAction = 'menu';
            menu.title = 'More actions';
            menu.addEventListener('click', () => BroHomeRowMenu.open(menu, [
                { label: 'Edit task', icon: '#icon-edit', action: () => setComposerOpen(true, task) },
                { label: 'Delete task', icon: '#icon-delete', danger: true, action: removeTask }
            ], `Actions for ${name.textContent}`));
            row.append(label, menu);
            (checkbox.checked ? completedFragment : openFragment).append(row);
            if (task.id === taskId) {
                restoreFocus = checkbox.checked && !completed.open
                    ? completedSummary
                    : action === 'toggle' ? checkbox : menu;
            }
        }
        rows.replaceChildren(openFragment);
        completedRows.replaceChildren(completedFragment);
        if (taskId && !panel.hidden && !body.hidden) (restoreFocus || (form.hidden ? newTask : title)).focus();
        if (!cached) panelStatus.textContent = snapshot.syncStatus?.error && snapshot.syncStatus.listId === snapshot.listId ? '' : 'Loading tasks…';
        else if (!openTasks.length) panelStatus.textContent = 'No open tasks.';
        else panelStatus.textContent = '';
    }

    function renderSyncButton() {
        syncButton.disabled = busy || syncing;
        syncButton.toggleAttribute('data-syncing', syncing);
        const state = rendered?.syncStatus;
        updateSyncStatus(state?.listId === rendered?.listId ? state : null, syncing, Boolean(rendered?.auth));
    }

    async function sync() {
        syncing = true;
        renderSyncButton();
        try {
            const { auth, listId, cache, syncStatus } = await googleTasks.read();
            if (!auth) return;
            const key = googleTasks.keys.sync;
            try {
                // Keep tasks available if list metadata fails to load.
                const tasks = await googleTasks.fetchTasks(listId);
                await googleTasks.cacheTasks(listId, tasks, cache?.lists || []);
                const lists = await googleTasks.fetchLists();
                await googleTasks.cacheTasks(listId, tasks, lists);
                await chrome.storage.local.set({ [key]: { listId, lastSyncedAt: Date.now() } });
            } catch (error) {
                const lastSyncedAt = syncStatus?.listId === listId ? syncStatus.lastSyncedAt : null;
                await chrome.storage.local.set({ [key]: { listId, lastSyncedAt, error: error.message } });
                throw error;
            }
        } finally {
            syncing = false;
            renderSyncButton();
        }
    }

    async function syncFromPanel() {
        try {
            await sync();
        } catch {
            // The card displays the persisted sync error separately from task actions.
        }
    }

    async function run(status, operation) {
        if (busy) return;
        busy = true;
        const focus = document.activeElement;
        for (const control of document.querySelectorAll('[data-google-tasks-action], #googleTasksForm input, .google-tasks-rows button, .google-tasks-rows input')) {
            control.disabled = true;
        }
        status.textContent = '';
        let message;
        try {
            message = await googleTasks.withLock(operation);
        } catch (error) {
            message = error.message;
        } finally {
            busy = false;
            const currentFocus = document.activeElement;
            render(await googleTasks.read(), currentFocus === document.body ? focus : currentFocus);
            if (status !== panelStatus || message) status.textContent = message || '';
        }
    }

    function mutate(listId, operation, taskId, onSuccess) {
        const connectionId = rendered?.auth?.connectionId;
        return run(panelStatus, async () => {
            const { auth, cache, listId: activeList } = await googleTasks.read();
            if (!auth || auth.connectionId !== connectionId || activeList !== listId) {
                throw new Error('The active Google connection or task list changed. Try again.');
            }
            const result = await operation();
            onSuccess?.();

            const current = cache?.listId === listId ? cache.tasks : [];
            const tasks = taskId
                ? current.flatMap(task => task.id === taskId ? (result ? [result] : []) : [task])
                : [result, ...current];
            try {
                await googleTasks.cacheTasks(listId, tasks, cache?.lists || []);
            } catch {
                return 'Google saved the change. Use Sync to update the local cache.';
            }
        });
    }

    async function copyUrl() {
        try {
            await navigator.clipboard.writeText(authUrl.value);
            return 'Approval link copied. Open it in the browser where your Google account is signed in.';
        } catch {
            authUrl.focus();
            authUrl.select();
            return 'Copy the approval link below and open it in the other browser.';
        }
    }

    function restoreSettings({ auth, pending }) {
        clientId.value = pending?.clientId || auth?.clientId || packagedClient?.clientId || '';
        redirect.value = pending?.redirectUri || auth?.redirectUri || googleTasks.defaultRedirect;
        secret.value = auth?.clientId === clientId.value ? auth?.clientSecret || '' : '';
        credentials.hidden = Boolean(packagedClient);
        const manualPending = pending && !pending.sameBrowser;
        authUrl.value = manualPending ? googleTasks.authorizationUrl(pending) : '';
        setManualApprovalOpen(Boolean(manualPending));
        setSetupOpen(Boolean(manualPending && !googleTasks.hasDriveScope(auth)));
    }

    function setManualApprovalOpen(open) {
        element('googleTasksManualApproval').hidden = !open;
        element('googleTasksGenerate').setAttribute('aria-expanded', String(open));
    }

    clientId.addEventListener('input', () => { secret.value = ''; });

    async function completeConnection(callback, manualSecret) {
        await googleTasks.connect(callback, manualSecret);
        pasted.value = '';
        authUrl.value = '';
        setManualApprovalOpen(false);
        try {
            await sync();
            const { auth } = await googleTasks.read();
            return googleTasks.hasDriveScope(auth)
                ? 'Google Tasks, Notes, and Bookmarks connected.'
                : 'Google Tasks connected. Authorize Google Drive to enable Notes and Bookmarks.';
        } catch (error) {
            return `Connected. Sync failed: ${error.message}`;
        }
    }

    element('googleTasksSignIn').addEventListener('click', async () => {
        if (busy) return;
        busy = true;
        let state;
        try {
            const bundled = await googleTasks.loadPackagedClient();
            const redirectUri = bundled ? googleTasks.defaultRedirect : redirect.value.trim();
            settingsStatus.textContent = 'Opening Google sign-in…';
            render(await googleTasks.read());
            const manualSecret = bundled ? '' : secret.value.trim();
            const authorizationUrl = await googleTasks.withLock(() => googleTasks.begin(
                bundled?.clientId || clientId.value.trim(), redirectUri, { sameBrowser: true }
            ));
            state = new URL(authorizationUrl).searchParams.get('state');
            authUrl.value = '';
            pasted.value = '';
            setManualApprovalOpen(false);
            settingsStatus.textContent = 'Finish approval in the Google tab. BroHome will connect automatically.';
            const callback = await googleSignIn.approve(state);
            settingsStatus.textContent = 'Google approval received. Completing the connection…';
            settingsStatus.textContent = await googleTasks.withLock(() => completeConnection(callback, manualSecret));
        } catch (error) {
            settingsStatus.textContent = error.message;
        } finally {
            busy = false;
            if (state) {
                await googleSignIn.clear(state);
                await googleTasks.withLock(() => googleTasks.cancelPending(state));
            }
            render(await googleTasks.read());
        }
    });

    element('googleTasksGenerate').addEventListener('click', () => run(settingsStatus, async () => {
        const bundled = await googleTasks.loadPackagedClient();
        const id = bundled?.clientId || clientId.value.trim();
        const uri = bundled ? googleTasks.defaultRedirect : redirect.value.trim();
        authUrl.value = await googleTasks.begin(id, uri);
        pasted.value = '';
        setManualApprovalOpen(true);
        return copyUrl();
    }));
    element('googleTasksCopy').addEventListener('click', async () => {
        settingsStatus.textContent = await copyUrl();
    });
    element('googleTasksConnect').addEventListener('click', () => run(settingsStatus, async () => {
        const { pending } = await googleTasks.read();
        const manualSecret = clientId.value.trim() === pending?.clientId ? secret.value.trim() : '';
        return completeConnection(pasted.value, manualSecret);
    }));
    disconnect.addEventListener('click', () => run(settingsStatus, async () => {
        await googleTasks.disconnect();
        restoreSettings({});
        pasted.value = '';
        setComposerOpen(false, null, false);
        return 'Google Tasks, Notes, and Bookmarks disconnected.';
    }));

    showMore.addEventListener('click', () => {
        showAllTasks = !showAllTasks;
        if (!showAllTasks) rows.scrollTop = 0;
        render(rendered);
    });
    syncButton.addEventListener('click', () => run(panelStatus, syncFromPanel));
    listSelect.addEventListener('change', () => {
        const listId = listSelect.value;
        run(panelStatus, async () => {
            const { auth } = await googleTasks.read();
            if (!auth) return;
            await googleTasks.selectList(listId);
            await syncFromPanel();
        });
    });

    function setComposerOpen(open, task = null, focus = true) {
        const previousTask = editingTask;
        editingTask = open ? task : null;
        form.reset();
        title.value = editingTask?.title || '';
        title.placeholder = editingTask ? 'Task title' : 'Add a task';
        due.value = editingTask?.due?.slice(0, 10) || '';
        dueOptions.open = Boolean(editingTask);
        form.hidden = !open;
        const action = editingTask ? 'Save task' : 'Add task';
        submit.setAttribute('aria-label', action);
        submit.title = action;
        submit.querySelector('use').setAttribute('href', editingTask ? '#icon-check' : '#icon-add');
        newTask.setAttribute('aria-expanded', String(open && !editingTask));
        const menuButtons = [...panel.querySelectorAll('.task-menu-btn')];
        if (focus) {
            if (open) title.focus();
            else (menuButtons.find(button => button.dataset.taskId === previousTask?.id) || newTask).focus();
        }
    }

    newTask.addEventListener('click', () => setComposerOpen(form.hidden || Boolean(editingTask)));
    element('googleTasksCancel').addEventListener('click', () => setComposerOpen(false));
    form.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') setComposerOpen(false);
    });

    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const value = title.value.trim();
        if (!value) {
            title.focus();
            return;
        }
        const { listId } = rendered;
        const date = due.value;
        const task = editingTask;
        if (task) {
            const changes = {};
            if (value !== task.title) changes.title = value;
            if (date !== (task.due?.slice(0, 10) || '')) changes.due = date ? `${date}T00:00:00.000Z` : null;
            if (!Object.keys(changes).length) {
                setComposerOpen(false);
                return;
            }
            await mutate(listId, () => googleTasks.updateTask(listId, task.id, changes), task.id,
                () => setComposerOpen(false));
        } else {
            await mutate(listId, () => googleTasks.createTask(listId, value, date), null,
                () => setComposerOpen(false));
        }
        if (form.hidden && document.activeElement === document.body) newTask.focus();
    });

    deferredDeletions.observe(entries => {
        queuedDeletes = entries;
        if (rendered && !busy) render(rendered);
    });

    chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== 'local' || busy || !Object.values(googleTasks.keys).some(key => key in changes)) return;
        googleTasks.read().then((snapshot) => {
            if (busy) return;
            if (googleTasks.keys.pending in changes || !snapshot.auth) restoreSettings(snapshot);
            render(snapshot);
        });
    });

    Promise.all([googleTasks.read(), googleTasks.loadPackagedClient(), dashboardPreferencesReady]).then(([snapshot, client, preferences]) => {
        applyTaskDisplayPreferences(preferences);
        packagedClient = client;
        restoreSettings(snapshot);
        render(snapshot);
        if (!snapshot.auth) return;
        if (snapshot.cache?.listId !== snapshot.listId) {
            run(panelStatus, syncFromPanel);
            return;
        }
        void googleTasks.withLock(syncFromPanel);
    });
})();
