(() => {
    const notices = document.getElementById('deletionNotices');

    let entries = [];
    let expiryTimer;

    function render() {
        clearTimeout(expiryTimer);
        const now = Date.now();
        let nextDeadline = Infinity;
        let needsCommit = false;
        const focusedId = document.activeElement?.dataset.deletion;
        notices.replaceChildren();
        for (const entry of entries) {
            if (!entry.error && !entry.committing) {
                if (entry.deadline <= now) {
                    needsCommit = true;
                    continue;
                }
                nextDeadline = Math.min(nextDeadline, entry.deadline);
            }
            const notice = document.createElement('div');
            notice.className = 'deletion-notice';
            const text = document.createElement('span');
            const item = entry.title || (entry.kind === 'note' ? 'Note' : 'Task');
            text.textContent = entry.error ? `Could not delete “${item}”. ${entry.error}`
                : entry.committing ? `Deleting “${item}”…` : `“${item}” removed.`;
            notice.append(text);
            if (!entry.committing || entry.error) {
                const button = document.createElement('button');
                button.className = 'btn-secondary';
                button.type = 'button';
                button.dataset.deletion = entry.key;
                button.textContent = entry.error ? 'Dismiss' : 'Undo';
                button.setAttribute('aria-label', `${button.textContent} ${item}`);
                button.addEventListener('click', () => deferredDeletions.dismiss(entry.key).catch(error => {
                    text.textContent = error.message;
                }));
                notice.append(button);
            }
            notices.append(notice);
        }
        if (focusedId) {
            [...notices.querySelectorAll('button')].find(button => button.dataset.deletion === focusedId)?.focus();
        }
        if (Number.isFinite(nextDeadline)) {
            expiryTimer = setTimeout(render, Math.max(0, nextDeadline - Date.now()));
        }
        if (needsCommit) {
            chrome.runtime.sendMessage?.({ type: 'brohome-process-deletions' }).catch(() => {});
        }
    }

    deferredDeletions.observe(updated => {
        entries = updated;
        render();
    });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });
})();
