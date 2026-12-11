// Google Tasks settings and dashboard. The integration can run without Raindrop.
(() => {
    const element = (id) => document.getElementById(id);
    const panel = element('googleTasksPanel');
    const body = element('googleTasksBody');
    const panelToggle = element('googleTasksPanelToggle');
    const listSelect = element('googleTasksList');
    const rows = element('googleTasksRows');
    const completed = element('googleTasksCompleted');
    const completedRows = element('googleTasksCompletedRows');
    const completedSummary = element('googleTasksCompletedSummary');
    const taskCount = element('googleTasksCount');
    const dueOptions = element('googleTasksDueOptions');
    const newTask = element('googleTasksNew');
    const form = element('googleTasksForm');
    const title = element('googleTasksTitle');
    const due = element('googleTasksDue');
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
    let busy = false;
    let rendered;
    let packagedClient;
    let visibilityPreference;
    let completedPreference;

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
    }

    panelToggle.addEventListener('click', () => setPanelOpen(body.hidden));
    document.addEventListener('dashboard-preferences-change', ({ detail }) => {
        applyTaskDisplayPreferences(detail);
        if (rendered && !busy) render(rendered);
    });

    function setSetupOpen(open) {
        setup.hidden = !open;
        setupToggle.setAttribute('aria-expanded', String(open));
        setupToggle.textContent = open ? 'Cancel' : 'Connect';
    }

    setupToggle.addEventListener('click', () => {
        setSetupOpen(setup.hidden);
        if (!setup.hidden) (packagedClient ? element('googleTasksGenerate') : clientId).focus();
    });
    function render(snapshot, focus = document.activeElement) {
        rendered = snapshot;
        panel.hidden = !snapshot.auth || visibilityPreference === 'hidden';
        const connected = Boolean(snapshot.auth);
        disconnect.hidden = !connected;
        setupToggle.hidden = connected;
        connectionStatus.textContent = connected ? 'Connected' : snapshot.pending ? 'Authorization pending' : 'Disconnected';
        connectionStatus.dataset.connected = String(connected);
        if (connected && !setup.hidden) {
            setSetupOpen(false);
            if (setup.contains(focus) && document.getElementById('modalBackdrop').classList.contains('active')) {
                disconnect.focus();
            }
        }
        for (const control of document.querySelectorAll('[data-google-tasks-action]')) {
            control.disabled = busy;
        }
        element('googleTasksCopy').disabled = !authUrl.value || busy;
        element('googleTasksConnect').disabled = !snapshot.pending || busy;
        if (!snapshot.auth) {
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

        const openTasks = [];
        const completedTasks = [];
        for (const task of cached?.tasks || []) {
            (task.status === 'completed' ? completedTasks : openTasks).push(task);
        }
        openTasks.sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
        completedTasks.sort((a, b) => (b.completed || '').localeCompare(a.completed || ''));
        taskCount.textContent = cached ? `${openTasks.length} open` : '';
        completedSummary.textContent = `Completed (${completedTasks.length})`;
        completed.hidden = completedTasks.length === 0 || completedPreference === 'hidden';

        const now = new Date();
        const today = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
        const openFragment = document.createDocumentFragment();
        const completedFragment = document.createDocumentFragment();
        let restoreFocus;
        for (const task of completed.hidden ? openTasks : [...openTasks, ...completedTasks]) {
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
                    date.textContent = date.dateTime === today ? 'Due today' : `Overdue · ${formatted}`;
                }
                content.append(date);
            }

            const remove = document.createElement('button');
            remove.type = 'button';
            remove.className = 'action-btn control-icon task-delete-btn';
            remove.innerHTML = '<svg class="action-icon" aria-hidden="true"><use href="#icon-delete"/></svg>';
            remove.setAttribute('aria-label', `Delete ${name.textContent}`);
            remove.disabled = busy;
            remove.dataset.taskId = task.id;
            remove.dataset.taskAction = 'delete';
            remove.title = 'Delete task';
            remove.addEventListener('click', () => mutate(
                snapshot.listId, () => googleTasks.deleteTask(snapshot.listId, task.id), task.id
            ));
            row.append(remove);
            (checkbox.checked ? completedFragment : openFragment).append(row);
            if (task.id === taskId) {
                restoreFocus = checkbox.checked && !completed.open
                    ? completedSummary
                    : action === 'toggle' ? checkbox : remove;
            }
        }
        rows.replaceChildren(openFragment);
        completedRows.replaceChildren(completedFragment);
        if (taskId && !panel.hidden && !body.hidden) (restoreFocus || (form.hidden ? newTask : title)).focus();
        if (!cached) panelStatus.textContent = 'Loading tasks…';
        else if (!openTasks.length) panelStatus.textContent = 'No open tasks.';
        else panelStatus.textContent = '';
    }

    async function sync() {
        const { auth, listId, cache } = await googleTasks.read();
        if (!auth) return;
        // Keep tasks available if list metadata fails to load.
        const tasks = await googleTasks.fetchTasks(listId);
        await googleTasks.cacheTasks(listId, tasks, cache?.lists || []);
        const lists = await googleTasks.fetchLists();
        await googleTasks.cacheTasks(listId, tasks, lists);
    }

    async function run(status, operation) {
        if (busy) return;
        busy = true;
        const focus = document.activeElement;
        for (const control of document.querySelectorAll('[data-google-tasks-action], .google-tasks-rows button, .google-tasks-rows input')) {
            control.disabled = true;
        }
        status.textContent = 'Working…';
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
        return run(panelStatus, async () => {
            const { auth, cache, listId: activeList } = await googleTasks.read();
            if (!auth || activeList !== listId) throw new Error('The active list changed. Try again.');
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
            return 'Copied. Open the URL in the browser where you are signed in.';
        } catch {
            authUrl.focus();
            authUrl.select();
            return 'Select and copy the authorization URL below.';
        }
    }

    function restoreSettings({ auth, pending }) {
        clientId.value = pending?.clientId || auth?.clientId || packagedClient?.clientId || '';
        redirect.value = pending?.redirectUri || auth?.redirectUri || googleTasks.defaultRedirect;
        secret.value = auth?.clientId === clientId.value ? auth?.clientSecret || '' : '';
        credentials.hidden = Boolean(packagedClient);
        authUrl.value = pending ? googleTasks.authorizationUrl(pending) : '';
        setSetupOpen(Boolean(pending && !auth));
    }

    clientId.addEventListener('input', () => { secret.value = ''; });

    element('googleTasksGenerate').addEventListener('click', () => run(settingsStatus, async () => {
        const bundled = await googleTasks.loadPackagedClient();
        const id = bundled?.clientId || clientId.value.trim();
        const uri = bundled ? googleTasks.defaultRedirect : redirect.value.trim();
        authUrl.value = await googleTasks.begin(id, uri);
        pasted.value = '';
        return copyUrl();
    }));
    element('googleTasksCopy').addEventListener('click', async () => {
        settingsStatus.textContent = await copyUrl();
    });
    element('googleTasksConnect').addEventListener('click', () => run(settingsStatus, async () => {
        const { pending } = await googleTasks.read();
        const manualSecret = clientId.value.trim() === pending?.clientId ? secret.value.trim() : '';
        await googleTasks.connect(pasted.value, manualSecret);
        pasted.value = '';
        authUrl.value = '';
        try {
            await sync();
            return 'Google Tasks connected.';
        } catch (error) {
            return `Connected. Sync failed: ${error.message}`;
        }
    }));
    disconnect.addEventListener('click', () => run(settingsStatus, async () => {
        await googleTasks.disconnect();
        restoreSettings({});
        pasted.value = '';
        form.reset();
        dueOptions.open = false;
        form.hidden = true;
        newTask.setAttribute('aria-expanded', 'false');
        return 'Google Tasks disconnected.';
    }));

    element('googleTasksSync').addEventListener('click', () => run(panelStatus, sync));
    listSelect.addEventListener('change', () => {
        const listId = listSelect.value;
        run(panelStatus, async () => {
            const { auth } = await googleTasks.read();
            if (!auth) return;
            await googleTasks.selectList(listId);
            await sync();
        });
    });

    function setComposerOpen(open) {
        form.hidden = !open;
        newTask.setAttribute('aria-expanded', String(open));
        (open ? title : newTask).focus();
    }

    newTask.addEventListener('click', () => setComposerOpen(form.hidden));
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
        await mutate(listId, () => googleTasks.createTask(listId, value, date), null, () => {
            if (title.value.trim() === value && due.value === date) {
                form.reset();
                dueOptions.open = false;
                setComposerOpen(false);
            }
        });
        if (form.hidden && document.activeElement === document.body) newTask.focus();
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
            run(panelStatus, sync);
            return;
        }
        googleTasks.withLock(sync).catch((error) => {
            if (!busy && !panel.hidden) panelStatus.textContent = `Sync failed: ${error.message}`;
        });
    });
})();
