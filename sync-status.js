function createSyncStatus(element) {
    const relative = new Intl.RelativeTimeFormat(undefined, { numeric: 'always', style: 'short' });
    const absolute = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
    let state;
    let active = false;
    let visible = false;

    function render() {
        const timestamp = state?.lastSyncedAt;
        let age;
        if (timestamp) {
            const minutes = Math.max(0, Math.floor((Date.now() - timestamp) / 60000));
            age = minutes < 1 ? 'just now'
                : minutes < 60 ? relative.format(-minutes, 'minute')
                : minutes < 1440 ? relative.format(-Math.floor(minutes / 60), 'hour')
                : relative.format(-Math.floor(minutes / 1440), 'day');
        }
        element.hidden = !visible;
        const label = active ? 'Syncing…'
            : state?.error ? (age ? 'Sync failed · last synced ' + age : 'Sync failed · never synced')
            : age ? 'Synced ' + age : 'Not synced yet';
        if (element.textContent !== label) element.textContent = label;
        element.title = [
            state?.error,
            timestamp && 'Last successful sync ' + absolute.format(timestamp)
        ].filter(Boolean).join('\n');
    }

    setInterval(() => { if (visible && !active) render(); }, 30000);
    return function update(nextState, syncing, show) {
        state = nextState;
        active = syncing;
        visible = show;
        render();
    };
}
