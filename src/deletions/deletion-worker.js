importScripts('../tasks/google-tasks.js', '../notes/google-drive-notes.js', 'deferred-deletions.js');
importScripts('../tasks/google-sign-in-worker.js');
importScripts('../wallpapers/commons-cache.js', '../wallpapers/commons-worker.js');

const alarmName = 'brohome-delete-queue';
let timer;
let processing = false;
let scheduleVersion = 0;

async function schedule() {
    const version = ++scheduleVersion;
    clearTimeout(timer);
    const pending = (await deferredDeletions.read()).filter(entry => !entry.error);
    if (version !== scheduleVersion) return;
    if (!pending.length) {
        await chrome.alarms.clear(alarmName);
        return;
    }

    const deadline = Math.min(...pending.map(entry => entry.committing ? Date.now() : entry.deadline));
    // The timer handles the short Undo window. The alarm recovers the queue after worker suspension.
    if (!processing) timer = setTimeout(processQueue, Math.max(0, deadline - Date.now()));
    await chrome.alarms.create(alarmName, { when: Math.max(deadline, Date.now() + 30000) });
}

async function commit(entry) {
    await googleTasks.withLock(async () => {
        const { auth } = await googleTasks.read();
        if (!auth || (auth.connectionId ?? null) !== entry.connectionId) throw new Error('The Google connection changed.');
        if (entry.kind === 'note') {
            await googleDriveNotes.trashLocked(entry.id, entry.connectionId);
            return;
        }
        try {
            await googleTasks.deleteTask(entry.listId, entry.id);
        } catch (error) {
            if (error.status !== 404 && error.status !== 410) throw error;
        }
        const { cache } = await googleTasks.read();
        if (cache?.listId === entry.listId) {
            try {
                await googleTasks.cacheTasks(entry.listId, cache.tasks.filter(task => task.id !== entry.id), cache.lists);
            } catch (error) {
                console.warn('Could not update the task cache after deletion.', error);
            }
        }
    });
}

async function processQueue() {
    if (processing) return;
    processing = true;
    try {
        for (;;) {
            let entry;
            await deferredDeletions.change(entries => {
                entry = entries.find(item => !item.error && (item.committing || item.deadline <= Date.now()));
                if (!entry || entry.committing) return;
                return entries.map(item => item.key === entry.key ? { ...item, committing: true } : item);
            });
            if (!entry) break;
            let error;
            try {
                await commit(entry);
            } catch (failure) {
                error = failure.message || 'The request failed.';
            }
            await deferredDeletions.change(entries => error
                ? entries.map(item => item.key === entry.key ? { ...item, error } : item)
                : entries.filter(item => item.key !== entry.key));
        }
    } catch (error) {
        console.warn('Could not process pending deletions.', error);
    } finally {
        processing = false;
        void schedule().catch(console.warn);
    }
}

chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes[deferredDeletions.key]) void schedule().catch(console.warn);
});
chrome.alarms.onAlarm.addListener(alarm => {
    if (alarm.name === alarmName) void processQueue();
});
chrome.runtime.onMessage.addListener(message => {
    if (message?.type === 'brohome-process-deletions') void processQueue();
});
chrome.runtime.onStartup.addListener(() => { void schedule().catch(console.warn); });
void schedule().catch(console.warn);
