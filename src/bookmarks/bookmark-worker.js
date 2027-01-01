chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (message?.type !== 'brohome-add-bookmark' || sender.url !== chrome.runtime.getURL('src/bookmarks/popup.html')) {
        return;
    }

    googleDriveBookmarks.addBookmark(message.bookmark, message.connectionId).then(
        () => reply({ ok: true }),
        error => reply({
            error: error.status === 412 ? 'The library changed while saving. Try again.' : error.message
        })
    );
    return true;
});
