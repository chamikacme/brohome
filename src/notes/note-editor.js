(() => {
    const params = new URLSearchParams(location.search);
    let id = params.get('id') || '';
    if (params.get('from') === 'library') {
        const back = document.getElementById('noteBack');
        back.href = 'library.html';
        back.querySelector('span').textContent = 'Notes library';
    }
    let connectionId;
    let savedTitle = '';
    let savedContent = '';
    let modifiedTime;
    let ready = false;
    let busy = false;
    let checking = false;
    let errorMessage = '';

    const title = document.getElementById('noteTitle');
    const content = document.getElementById('noteContent');
    const modeButtons = {
        write: document.getElementById('noteWriteMode'),
        source: document.getElementById('noteSourceMode')
    };
    const richSurface = document.getElementById('noteRichContent');
    const toolbar = document.getElementById('noteFormatting');
    const blockStyle = document.getElementById('noteBlockStyle');
    const formatButtons = [...toolbar.querySelectorAll('[data-format]')];
    const formatCommands = {
        bold: 'toggleBold',
        italic: 'toggleItalic',
        bulletList: 'toggleBulletList',
        orderedList: 'toggleOrderedList',
        blockquote: 'toggleBlockquote',
        codeBlock: 'toggleCodeBlock'
    };
    let mode = 'write';
    let sourceAtEntry;
    let originalMarkdown = '';
    let originalDocument;

    const save = document.getElementById('noteSave');
    const remove = document.getElementById('noteDelete');
    const status = document.getElementById('noteStatus');
    const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
    const isDirty = () => title.value !== savedTitle || content.value !== savedContent;

    function confirmLeaving(event) {
        event.preventDefault();
        event.returnValue = '';
    }

    const rich = BroHomeRichText.createEditor(richSurface, ({ editor }) => {
        if (mode !== 'write') return;
        content.value = originalDocument?.eq(editor.state.doc) ? originalMarkdown : editor.getMarkdown();
        errorMessage = '';
        render();
    }, ({ editor }) => updateFormatting(editor));

    function loadFormattedDraft() {
        originalMarkdown = content.value;
        rich.chain().setMeta('addToHistory', false)
            .setContent(originalMarkdown, { contentType: 'markdown', emitUpdate: false }).run();
        originalDocument = rich.state.doc;
    }

    function updateFormatting(editor) {
        const editable = ready && !busy && !checking && mode === 'write';
        blockStyle.disabled = !editable;
        const level = editor.getAttributes('heading').level;
        blockStyle.value = editor.isActive('heading') ? 'h' + level : 'paragraph';
        for (const button of formatButtons) {
            const format = button.dataset.format;
            const command = formatCommands[format];
            button.disabled = !editable || Boolean(command && !editor.can()[command]());
            if (button.hasAttribute('aria-pressed')) {
                button.setAttribute('aria-pressed', String(editor.isActive(format)));
            }
        }
    }

    function renderMode() {
        for (const [name, button] of Object.entries(modeButtons)) {
            button.disabled = !ready || busy;
            button.setAttribute('aria-pressed', String(mode === name));
        }
        content.hidden = mode !== 'source';
        richSurface.hidden = mode === 'source';
        toolbar.hidden = mode !== 'write';
        const editable = ready && !busy && !checking && mode === 'write';
        if (rich.isEditable !== editable) rich.setEditable(editable, false);
        rich.view.dom.setAttribute('aria-readonly', String(!editable));
        updateFormatting(rich);
    }

    for (const [name, button] of Object.entries(modeButtons)) {
        button.addEventListener('click', () => {
            if (name !== mode) {
                if (mode === 'source' && content.value !== sourceAtEntry) loadFormattedDraft();
                if (name === 'source') sourceAtEntry = content.value;
                mode = name;
                render();
            }
            if (mode === 'write') rich.commands.focus();
            if (mode === 'source') content.focus();
        });
    }
    blockStyle.addEventListener('change', () => {
        const style = blockStyle.value;
        const command = rich.chain().focus();
        if (style === 'paragraph') command.setParagraph().run();
        else command.setHeading({ level: Number(style.slice(1)) }).run();
    });

    for (const button of formatButtons) {
        button.addEventListener('pointerdown', (event) => event.preventDefault());
        button.addEventListener('click', () => {
            const command = formatCommands[button.dataset.format];
            if (command) {
                rich.chain().focus()[command]().run();
                return;
            }

            const current = rich.getAttributes('link').href;
            const href = prompt('Enter an HTTPS or HTTP link. Leave blank to remove the link.', current || '')?.trim();
            if (href === undefined) return;
            if (!href) {
                rich.chain().focus().extendMarkRange('link').unsetLink().run();
            } else if (!/^https?:\/\/[^/\s]+/i.test(href)) {
                errorMessage = 'Enter a valid web link beginning with https:// or http://.';
                render();
            } else if (rich.state.selection.empty && !current) {
                rich.chain().focus().insertContent({
                    type: 'text', text: href, marks: [{ type: 'link', attrs: { href } }]
                }).run();
            } else {
                rich.chain().focus().extendMarkRange('link').setLink({ href }).run();
            }
        });
    }

    function render() {
        renderMode();
        const dirty = isDirty();
        title.disabled = content.disabled = !ready;
        title.readOnly = content.readOnly = busy || checking;
        save.disabled = !ready || busy || checking || !dirty || (!id && !title.value.trim() && !content.value.trim());
        remove.hidden = !id || !ready;
        remove.disabled = busy || checking;
        if (dirty) window.addEventListener('beforeunload', confirmLeaving);
        else window.removeEventListener('beforeunload', confirmLeaving);
        status.textContent = errorMessage || (busy ? 'Saving to Google Drive…'
            : checking ? 'Checking for updates…'
            : dirty ? 'Unsaved changes'
            : modifiedTime ? 'Last saved ' + dateFormat.format(new Date(modifiedTime))
            : ready ? 'New note' : 'Opening editor…');
        document.title = (savedTitle || 'New note') + ' · BroHome';
    }

    document.getElementById('noteForm').addEventListener('submit', async (event) => {
        event.preventDefault();
        if (save.disabled) return;
        busy = true;
        errorMessage = '';
        const draft = { id, title: title.value, content: content.value, connectionId };
        render();
        try {
            const note = await googleDriveNotes.save(draft);
            const isNew = !id;
            id = note.id;
            savedTitle = title.value = note.name;
            savedContent = draft.content;
            if (mode !== 'source') {
                originalMarkdown = savedContent;
                originalDocument = rich.state.doc;
            }
            modifiedTime = note.modifiedTime;
            if (isNew) {
                const url = new URL(location.href);
                url.searchParams.set('id', id);
                history.replaceState(null, '', url.href);
            }
        } catch (error) {
            errorMessage = 'Could not save. ' + error.message;
        } finally {
            busy = false;
            render();
        }
    });

    remove.addEventListener('click', async () => {
        if (busy || checking || !id || (isDirty() && !confirm('Discard unsaved edits and delete this note?'))) return;
        busy = true;
        errorMessage = 'Removing note…';
        render();
        try {
            await deferredDeletions.enqueue({ kind: 'note', id, title: savedTitle, connectionId });
            savedTitle = title.value;
            savedContent = content.value;
            window.removeEventListener('beforeunload', confirmLeaving);
            location.replace(chrome.runtime.getURL('src/dashboard/index.html'));
        } catch (error) {
            errorMessage = 'Could not move note to Trash. ' + error.message;
            busy = false;
            render();
        }
    });

    for (const field of [title, content]) {
        field.addEventListener('input', () => {
            errorMessage = '';
            render();
        });
    }
    window.addEventListener('keydown', (event) => {
        if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 's') return;
        event.preventDefault();
        if (!save.disabled) save.click();
    });

    function applyTheme(tone) {
        document.documentElement.dataset.theme = tone === 'light' ? 'light' : 'dark';
    }
    chrome.storage.onChanged.addListener((changes, area) => {
        if (area === 'local' && changes.glass_theme) applyTheme(changes.glass_theme.newValue);
    });

    function showNote(note) {
        savedTitle = title.value = note.name;
        content.value = note.content;
        savedContent = content.value;
        loadFormattedDraft();
        modifiedTime = note.modifiedTime;
        ready = true;
    }

    async function initialize() {
        const { glass_theme: tone } = await chrome.storage.local.get('glass_theme');
        applyTheme(tone);
        const { auth } = await googleTasks.read();
        if (!googleTasks.hasDriveScope(auth)) throw new Error('Authorize Google Drive in BroHome Settings, then reopen the editor.');
        connectionId = auth.connectionId;
        if (id) {
            const cached = await googleDriveNotes.getCached(id, connectionId);
            if (cached) {
                checking = true;
                showNote(cached);
                render();
            }
            try {
                showNote(await googleDriveNotes.get(id, connectionId));
            } catch (error) {
                if (error.status === 404 || !cached || !await googleDriveNotes.getCached(id, connectionId)) {
                    title.value = savedTitle = '';
                    content.value = savedContent = '';
                    loadFormattedDraft();
                    modifiedTime = undefined;
                    ready = false;
                    throw error;
                }
                errorMessage = 'Showing the cached note. ' + error.message;
            } finally {
                checking = false;
            }
        }
        ready = true;
        render();
        if (!id) title.focus();
    }
    initialize().catch((error) => {
        errorMessage = error.message;
        render();
    });
})();
