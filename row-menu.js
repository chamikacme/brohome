// Shared ⋯ action menus for dashboard rows and dialogs. One menu is open at a time.
const BroHomeRowMenu = (() => {
    let openState;
    let sequence = 0;

    function close({ restoreFocus = false } = {}) {
        if (!openState) return;
        const state = openState;
        openState = undefined;
        state.panel.remove();
        state.trigger.setAttribute('aria-expanded', 'false');
        document.removeEventListener('pointerdown', state.onPointerDown, true);
        document.removeEventListener('keydown', state.onKeyDown, true);
        window.removeEventListener('resize', state.onDismiss);
        window.removeEventListener('scroll', state.onDismiss, true);
        if (restoreFocus && state.trigger.isConnected) state.trigger.focus();
    }

    function place(panel, trigger) {
        const margin = 8;
        const gap = 4;
        const rect = trigger.getBoundingClientRect();
        panel.hidden = false;
        panel.style.visibility = 'hidden';
        const bounds = panel.getBoundingClientRect();
        let top = rect.bottom + gap;
        if (top + bounds.height > window.innerHeight - margin) top = rect.top - bounds.height - gap;
        top = Math.max(margin, Math.min(top, window.innerHeight - bounds.height - margin));
        let left = rect.right - bounds.width;
        left = Math.max(margin, Math.min(left, window.innerWidth - bounds.width - margin));
        panel.style.top = top + 'px';
        panel.style.left = left + 'px';
        panel.style.visibility = '';
    }

    function createItem(item) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'row-menu-item';
        button.setAttribute('role', 'menuitem');
        button.disabled = Boolean(item.disabled);
        button.classList.toggle('row-menu-danger', Boolean(item.danger));
        if (item.icon) {
            const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            svg.setAttribute('class', 'action-icon');
            svg.setAttribute('aria-hidden', 'true');
            const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
            use.setAttribute('href', item.icon);
            svg.append(use);
            button.append(svg);
        }
        button.append(document.createTextNode(item.label));
        return button;
    }

    function enabledItems(panel) {
        return [...panel.querySelectorAll('.row-menu-item:not(:disabled)')];
    }

    function moveFocus(panel, step) {
        const items = enabledItems(panel);
        if (!items.length) return;
        const index = items.indexOf(document.activeElement);
        const next = index < 0
            ? (step > 0 ? 0 : items.length - 1)
            : (index + step + items.length) % items.length;
        items[next].focus();
    }

    function open(trigger, items, label = 'More actions', container = document.body) {
        if (openState?.trigger === trigger) {
            close();
            return;
        }
        close();
        const panel = document.createElement('div');
        panel.className = 'row-menu';
        panel.id = 'row-menu-' + ++sequence;
        panel.setAttribute('role', 'menu');
        panel.setAttribute('aria-label', label);
        items.forEach((item) => {
            const button = createItem(item);
            button.addEventListener('click', () => {
                if (!button.disabled) {
                    close({ restoreFocus: true });
                    item.action();
                }
            });
            panel.append(button);
        });
        container.append(panel);
        trigger.setAttribute('aria-controls', panel.id);
        trigger.setAttribute('aria-expanded', 'true');
        place(panel, trigger);

        const state = {
            trigger,
            panel,
            onPointerDown: (event) => {
                if (panel.contains(event.target) || trigger.contains(event.target)) return;
                close();
            },
            onKeyDown: (event) => {
                if (!panel.contains(event.target)) return;
                if (event.key === 'Escape') {
                    event.preventDefault();
                    event.stopPropagation();
                    close({ restoreFocus: true });
                } else if (event.key === 'ArrowDown') {
                    event.preventDefault();
                    event.stopPropagation();
                    moveFocus(panel, 1);
                } else if (event.key === 'ArrowUp') {
                    event.preventDefault();
                    event.stopPropagation();
                    moveFocus(panel, -1);
                } else if (event.key === 'Home') {
                    event.preventDefault();
                    event.stopPropagation();
                    enabledItems(panel)[0]?.focus();
                } else if (event.key === 'End') {
                    event.preventDefault();
                    event.stopPropagation();
                    enabledItems(panel).at(-1)?.focus();
                } else if (event.key === 'Tab') {
                    close({ restoreFocus: true });
                }
            },
            onDismiss: () => close()
        };
        openState = state;
        document.addEventListener('pointerdown', state.onPointerDown, true);
        document.addEventListener('keydown', state.onKeyDown, true);
        window.addEventListener('resize', state.onDismiss);
        window.addEventListener('scroll', state.onDismiss, true);
        enabledItems(panel)[0]?.focus();
    }

    return { open, close };
})();
