// BroHome - Optimized Raindrop.io Homepage, Grouped Collections, Keyboard Nav, Custom Tags & Web Search

const STORAGE_KEYS = {
    TOKEN: 'raindrop_token',
    HOMEPAGE_CACHE: 'raindrop_homepage_cache',
    ALL_CACHE: 'raindrop_all_cache',
    TOOLS_CACHE: 'raindrop_tools_cache',
    COLLECTIONS_CACHE: 'raindrop_collections_cache',
    CACHE_TIME: 'raindrop_cache_time',
    BG_INDEX: 'current_bg_index',
    LOCAL_WALLPAPER_MODE: 'local_wallpaper_mode',
    CUSTOM_BG: 'custom_bg_data_url',
    CUSTOM_BG_NAME: 'custom_bg_name',
    GLASS_THEME: 'glass_theme',
    TIME_FORMAT: 'time_format',
    HOMEPAGE_TAGS: 'homepage_tags',
    DOCK_POSITION: 'dock_position',
    DASHBOARD: 'dashboard_preferences'
};

const BACKGROUNDS = [
    '../../assets/wallpapers/background.webp',
    '../../assets/wallpapers/background-2.webp',
    '../../assets/wallpapers/background-3.webp',
    '../../assets/wallpapers/background-4.webp'
];

// State
let homepageBookmarks = [];
let allBookmarks = [];
let toolsBookmarks = [];
let collections = [];
let searchPool = []; // Precomputed search pool for 0-allocation keystroke search
let viewMode = 'homepage'; // 'homepage' | 'all'
let currentBgIndex = 0;
let customBgDataUrl = '';
let customBgName = '';
let localWallpaperMode = 'system';
let wallpaperError = '';
let commonsWallpaperEnabled = false;
let commonsWallpaperUrl = '';
let commonsWallpaperRender = 0;
let glassTone = 'dark'; // 'dark' | 'light'
let timeFormat = '24'; // '24' | '12'
let dockPosition = 'bottom'; // 'bottom' | 'left' | 'right'
let homepageTags = ['homepage'];
let pendingHomepageTags = new Set(['homepage']);
let keyboardSelectedIndex = -1;
let lastDateString = '';

// DOM Elements
const clockEl = document.getElementById('clock');
const dateEl = document.getElementById('date');
const searchInput = document.getElementById('searchInput');
const bookmarkContainer = document.getElementById('bookmarkContainer');
const toolsDock = document.getElementById('toolsDock');
const dockItems = document.getElementById('dockItems');
const refreshBtn = document.getElementById('refreshBtn');
const toggleViewBtn = document.getElementById('toggleViewBtn');
const toggleViewIcon = document.getElementById('toggleViewIcon');
const sectionTitleEl = document.getElementById('bookmarkHeading');
const bookmarkCountEl = document.getElementById('bookmarkCount');
const settingsFab = document.getElementById('settingsFab');
const prevBgBtn = document.getElementById('prevBgBtn');
const nextBgBtn = document.getElementById('nextBgBtn');
const modalBackdrop = document.getElementById('modalBackdrop');
const modalCloseBtn = document.getElementById('modalCloseBtn');
const modalSaveBtn = document.getElementById('modalSaveBtn');
const disconnectBtn = document.getElementById('disconnectBtn');
const tokenInput = document.getElementById('tokenInput');
const glassToneChoices = document.getElementById('glassToneChoices');
const timeFormatChoices = document.getElementById('timeFormatChoices');
const dockPositionSelect = document.getElementById('dockPositionSelect');
const customBgInput = document.getElementById('customBgInput');
const chooseBgBtn = document.getElementById('chooseBgBtn');
const resetBgBtn = document.getElementById('resetBgBtn');
const customBgStatus = document.getElementById('customBgStatus');
const wallpaperSourceChoices = document.getElementById('wallpaperSourceChoices');
const customWallpaperStatus = document.getElementById('customWallpaperStatus');
const commonsWallpaperCredit = document.getElementById('commonsWallpaperCredit');
const retryWallpaperBtn = document.getElementById('retryWallpaperBtn');
const wallpaperInfoBtn = document.getElementById('wallpaperInfoBtn');
const wallpaperInfo = document.getElementById('wallpaperInfo');
const homepageWallpaperCredit = document.getElementById('homepageWallpaperCredit');
const tagChipsContainer = document.getElementById('tagChipsContainer');
const customTagInput = document.getElementById('customTagInput');
const addCustomTagBtn = document.getElementById('addCustomTagBtn');

// 1. Clock & Date (Optimized to avoid unnecessary DOM mutations)
function updateClock() {
    const now = new Date();
    const rawHours = now.getHours();
    const minutes = String(now.getMinutes()).padStart(2, '0');

    if (timeFormat === '12') {
        const period = rawHours >= 12 ? 'PM' : 'AM';
        const displayHours = rawHours % 12 || 12;
        clockEl.innerHTML = `${displayHours}:${minutes} <span class="clock-period">${period}</span>`;
    } else {
        const displayHours = String(rawHours).padStart(2, '0');
        clockEl.textContent = `${displayHours}:${minutes}`;
    }

    const dateStr = now.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
    if (dateStr !== lastDateString) {
        lastDateString = dateStr;
        dateEl.textContent = dateStr;
    }
}
setInterval(updateClock, 1000);

// 2. Glass Tone & Theme Helper
function setGlassTone(tone) {
    glassTone = tone === 'light' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', glassTone);
    chrome.storage.local.set({ [STORAGE_KEYS.GLASS_THEME]: glassTone });
}

function setTimeFormat(format) {
    timeFormat = format === '12' ? '12' : '24';
    updateClock();
    chrome.storage.local.set({ [STORAGE_KEYS.TIME_FORMAT]: timeFormat });
}

function setDockPosition(pos) {
    dockPosition = ['bottom', 'left', 'right'].includes(pos) ? pos : 'bottom';
    document.documentElement.setAttribute('data-dock-position', dockPosition);
    chrome.storage.local.set({ [STORAGE_KEYS.DOCK_POSITION]: dockPosition });
}

// 3. Storage Helpers
async function getStoredData(keys) {
    return new Promise((resolve) => {
        chrome.storage.local.get(keys, (result) => resolve(result));
    });
}

async function setStoredData(data) {
    return new Promise((resolve) => {
        chrome.storage.local.set(data, () => resolve());
    });
}

const dashboardFields = {
    density: document.getElementById('bookmarkDensityChoices'),
    bookmarkView: document.getElementById('defaultBookmarkViewChoices'),
    tasksVisibility: document.getElementById('tasksVisibilitySelect'),
    notesVisibility: document.getElementById('notesVisibilitySelect'),
    tasksListMode: document.getElementById('tasksListModeSelect'),
    notesListMode: document.getElementById('notesListModeSelect'),
    completedTasks: document.getElementById('completedTasksSelect'),
    wallpaperDimming: document.getElementById('wallpaperDimmingInput')
};
const wallpaperDimmingValue = document.getElementById('wallpaperDimmingValue');
let dashboardPreferences;

function applyWallpaperDimming(value) {
    document.documentElement.style.setProperty('--wallpaper-dimming', value / 100);
    wallpaperDimmingValue.value = `${value}%`;
}

function readPreferenceField(field) {
    return field instanceof HTMLFieldSetElement
        ? field.querySelector('input:checked')?.value
        : field.value;
}

function writePreferenceField(field, value) {
    if (field instanceof HTMLFieldSetElement) {
        const choices = [...field.querySelectorAll('input[type="radio"]')];
        (choices.find(choice => choice.value === value) || choices[0]).checked = true;
    } else {
        field.value = value;
    }
}

function applyDashboardPreferences(stored = {}) {
    const defaults = {
        density: 'compact',
        bookmarkView: 'homepage',
        tasksVisibility: 'visible',
        notesVisibility: 'visible',
        tasksListMode: 'all',
        notesListMode: 'all',
        completedTasks: 'collapsed',
        wallpaperDimming: 55
    };
    dashboardPreferences = { ...defaults, ...stored };
    for (const [name, field] of Object.entries(dashboardFields)) {
        const choices = field instanceof HTMLFieldSetElement ? field.elements : field.options;
        if (choices && !Array.from(choices).some(choice => choice.value === dashboardPreferences[name])) {
            dashboardPreferences[name] = defaults[name];
        }
    }

    const dimming = dashboardPreferences.wallpaperDimming;
    dashboardPreferences.wallpaperDimming = Number.isFinite(dimming)
        ? Math.max(0, Math.min(100, Math.round(dimming)))
        : defaults.wallpaperDimming;

    document.documentElement.dataset.bookmarkDensity = dashboardPreferences.density;
    applyWallpaperDimming(dashboardPreferences.wallpaperDimming);
    document.dispatchEvent(new CustomEvent('dashboard-preferences-change', { detail: dashboardPreferences }));
    return dashboardPreferences;
}

const dashboardPreferencesReady = getStoredData([STORAGE_KEYS.DASHBOARD])
    .then(stored => applyDashboardPreferences(stored[STORAGE_KEYS.DASHBOARD]));

dashboardFields.wallpaperDimming.addEventListener('input', () => {
    applyWallpaperDimming(dashboardFields.wallpaperDimming.valueAsNumber);
});

// Precomputes normalized search strings once per dataset update
function updateSearchPool() {
    const combinedMap = new Map();
    const all = [...allBookmarks, ...homepageBookmarks, ...toolsBookmarks];

    for (let i = 0; i < all.length; i++) {
        const item = all[i];
        if (item && item._id && !combinedMap.has(item._id)) {
            const title = item.title || '';
            const domain = item.domain || '';
            const excerpt = item.excerpt || '';
            const tags = Array.isArray(item.tags) ? item.tags.join(' ') : '';
            item._searchStr = `${title} ${domain} ${excerpt} ${tags}`.toLowerCase();
            combinedMap.set(item._id, item);
        }
    }
    searchPool = Array.from(combinedMap.values());
}

// Preloads wallpapers to guarantee zero-flicker background cycling
function preloadWallpapers() {
    for (let i = 0; i < BACKGROUNDS.length; i++) {
        const img = new Image();
        img.src = BACKGROUNDS[i];
    }
}

// 5. Bookmark Helpers & Card Creation
function isHomepageBookmark(item) {
    if (!item || !item.tags || !Array.isArray(item.tags)) return false;
    const active = (homepageTags && homepageTags.length > 0) ? homepageTags : ['homepage'];
    const lowerActive = active.map(t => t.trim().toLowerCase());
    return item.tags.some(t => typeof t === 'string' && lowerActive.includes(t.trim().toLowerCase()));
}

function isToolsBookmark(item) {
    if (!item || !item.tags || !Array.isArray(item.tags)) return false;
    return item.tags.some(t => typeof t === 'string' && t.trim().replace(/^#/, '').toLowerCase() === 'tools');
}

function getCleanDomain(domain, link) {
    if (domain) {
        return domain.replace(/^https?:\/\//i, '').replace(/^www\./i, '').split('/')[0];
    }
    if (link) {
        try {
            return new URL(link).hostname.replace(/^www\./i, '');
        } catch (e) {
            return '';
        }
    }
    return '';
}

function getHighResLogoUrl(domain) {
    const clean = getCleanDomain(domain);
    if (clean) {
        return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(clean)}&sz=128`;
    }
    return '';
}

function getDomainGradient(domain) {
    if (!domain) return 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)';
    let hash = 0;
    for (let i = 0; i < domain.length; i++) {
        hash = domain.charCodeAt(i) + ((hash << 5) - hash);
    }
    const h1 = Math.abs(hash % 360);
    const h2 = (h1 + 42) % 360;
    return `linear-gradient(135deg, hsl(${h1}, 70%, 38%) 0%, hsl(${h2}, 82%, 18%) 100%)`;
}

function canLoadSiteIcon(domain) {
    return Boolean(domain) && !domain.includes('localhost') && !domain.includes('127.0.0.1') &&
        !domain.startsWith('192.168.') && !domain.startsWith('10.');
}

function attachSmartIcon(img, cleanDomain, link, onExhausted, onAccepted) {
    if (!cleanDomain) {
        onExhausted();
        return;
    }

    let originFavicon = `https://${cleanDomain}/favicon.ico`;
    if (link) {
        try {
            const parsed = new URL(link);
            if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
                originFavicon = `${parsed.origin}/favicon.ico`;
            }
        } catch (e) { /* keep https fallback */ }
    }

    const sources = [
        { url: getHighResLogoUrl(cleanDomain), minSize: 17 }, // Reject Google S2 16x16 generic globe
        { url: `https://icons.duckduckgo.com/ip2/${encodeURIComponent(cleanDomain)}.ico`, minSize: 2 },
        { url: originFavicon, minSize: 2 }
    ];

    let idx = 0;
    const tryNext = () => {
        idx++;
        if (idx < sources.length) {
            img.src = sources[idx].url;
        } else {
            stopListening();
            onExhausted();
        }
    };
    function checkIcon() {
        const { minSize } = sources[idx];
        if (img.naturalWidth < minSize || img.naturalHeight < minSize) {
            tryNext();
            return;
        }

        stopListening();
        onAccepted?.();
    }

    function stopListening() {
        img.removeEventListener('load', checkIcon);
        img.removeEventListener('error', tryNext);
    }

    img.addEventListener('load', checkIcon);
    img.addEventListener('error', tryNext);
    img.src = sources[0].url;
}

function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
}

function createBookmarkCard(item) {
    const card = document.createElement('a');
    card.className = 'bookmark-card';
    card.href = item.link;
    card.title = item.title || item.link;

    const domain = getCleanDomain(item.domain, item.link);
    const displayTitle = item.title || domain || 'Untitled';
    const header = document.createElement('div');
    header.className = 'bookmark-header-row';

    const icon = document.createElement('span');
    icon.className = 'bookmark-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = (domain || displayTitle).charAt(0).toUpperCase();
    if (canLoadSiteIcon(domain)) {
        const image = document.createElement('img');
        image.className = 'bookmark-favicon';
        image.alt = '';
        image.loading = 'lazy';
        icon.appendChild(image);
        attachSmartIcon(image, domain, item.link, () => image.remove(), () => {
            icon.firstChild.remove();
            image.classList.add('loaded');
        });
    }

    const arrow = document.createElement('span');
    arrow.className = 'bookmark-arrow';
    arrow.setAttribute('aria-hidden', 'true');
    arrow.textContent = '↗';
    header.append(icon, arrow);

    const body = document.createElement('div');
    body.className = 'bookmark-body';

    const title = document.createElement('h3');
    title.className = 'bookmark-title';
    title.textContent = displayTitle;

    const hostname = document.createElement('div');
    hostname.className = 'bookmark-domain';
    hostname.textContent = domain;

    body.append(title, hostname);
    card.append(header, body);
    return card;
}

// 6. Views Rendering (Optimized with DocumentFragments)
function updateBookmarkViewButton(showAll) {
    const label = showAll ? 'Show all bookmarks' : 'Show Quick Access';
    toggleViewBtn.style.display = 'flex';
    toggleViewBtn.setAttribute('aria-label', label);
    toggleViewBtn.title = label;
    toggleViewIcon.setAttribute('href', showAll ? '#icon-bookmarks-all' : '#icon-bookmarks-quick');
}

function renderHomepageView() {
    clearKeyboardSelection();
    updateBookmarkViewButton(true);
    setBookmarkHeading('Quick Access', homepageBookmarks.length);
    bookmarkContainer.innerHTML = '';

    if (!homepageBookmarks || homepageBookmarks.length === 0) {
        const tagLabels = (homepageTags && homepageTags.length > 0) ? homepageTags : ['homepage'];
        const formattedTags = tagLabels.map(t => `#${escapeHtml(t)}`).join(', ');
        const boldTags = tagLabels.map(t => `<strong>${escapeHtml(t)}</strong>`).join(' or ');

        bookmarkContainer.innerHTML = `
            <div class="empty-state">
                <h3>No Bookmarks Tagged ${formattedTags}</h3>
                <p>Tag any bookmark in Raindrop with ${boldTags} to display it here on your home screen.</p>
            </div>
        `;
        return;
    }

    const grid = document.createElement('div');
    grid.className = 'grid';

    const fragment = document.createDocumentFragment();
    for (let i = 0; i < homepageBookmarks.length; i++) {
        fragment.appendChild(createBookmarkCard(homepageBookmarks[i]));
    }
    grid.appendChild(fragment);
    bookmarkContainer.appendChild(grid);
}

function setBookmarkHeading(title, count) {
    sectionTitleEl.textContent = title;
    bookmarkCountEl.hidden = count === undefined;
    bookmarkCountEl.textContent = count ?? '';
}

function renderGroupedCollectionsView() {
    clearKeyboardSelection();
    updateBookmarkViewButton(false);
    setBookmarkHeading('All Collections', allBookmarks.length);
    bookmarkContainer.innerHTML = '';
    appendBookmarkCollections();
}

function appendBookmarkCollections() {
    const groupMap = new Map();

    for (let i = 0; i < collections.length; i++) {
        const col = collections[i];
        groupMap.set(String(col._id), {
            title: col.title || 'Untitled Collection',
            items: []
        });
    }

    groupMap.set('-1', {
        title: 'Unsorted',
        items: []
    });

    for (let i = 0; i < allBookmarks.length; i++) {
        const item = allBookmarks[i];
        const colId = String(item.collection?.$id ?? item.collectionId ?? '-1');
        if (!groupMap.has(colId)) {
            groupMap.set(colId, {
                title: 'Other Bookmarks',
                items: []
            });
        }
        groupMap.get(colId).items.push(item);
    }

    const activeGroups = Array.from(groupMap.values()).filter(g => g.items.length > 0);

    if (activeGroups.length === 0) {
        bookmarkContainer.innerHTML = `
            <div class="empty-state">
                <h3>No Bookmarks Found</h3>
                <p>No bookmarks found in your Raindrop library.</p>
            </div>
        `;
        return;
    }

    const wrapper = document.createElement('div');
    wrapper.className = 'collections-wrapper';
    const wrapperFragment = document.createDocumentFragment();

    for (let i = 0; i < activeGroups.length; i++) {
        const group = activeGroups[i];
        const groupEl = document.createElement('section');
        groupEl.className = 'collection-group';

        const headerEl = document.createElement('div');
        headerEl.className = 'collection-group-header';
        headerEl.innerHTML = `
            <h2 class="collection-group-title">${escapeHtml(group.title)}</h2>
            <span class="collection-badge">${group.items.length}</span>
        `;

        const grid = document.createElement('div');
        grid.className = 'grid';

        const cardFragment = document.createDocumentFragment();
        for (let j = 0; j < group.items.length; j++) {
            cardFragment.appendChild(createBookmarkCard(group.items[j]));
        }
        grid.appendChild(cardFragment);

        groupEl.appendChild(headerEl);
        groupEl.appendChild(grid);
        wrapperFragment.appendChild(groupEl);
    }

    wrapper.appendChild(wrapperFragment);
    bookmarkContainer.appendChild(wrapper);
}

function updateActiveView() {
    if (viewMode === 'homepage') {
        renderHomepageView();
    } else {
        renderGroupedCollectionsView();
    }
}

// 6b. iOS Bottom Dock (Bookmarks tagged #tools)
function createFallbackToolIcon(item) {
    const cleanDomain = getCleanDomain(item.domain, item.link);
    const title = (item.title || cleanDomain || '').toLowerCase();
    const link = (item.link || '').toLowerCase();
    const tags = Array.isArray(item.tags) ? item.tags.join(' ').toLowerCase() : '';
    const context = `${title} ${cleanDomain} ${link} ${tags}`;

    const iconWrap = document.createElement('div');
    iconWrap.className = 'dock-proper-icon';
    iconWrap.style.background = getDomainGradient(cleanDomain || item.link || 'tool');

    let svgInner = '';

    if (/\b(term|cli|shell|bash|ssh|zsh|prompt|cmd|console|powershell)\b/.test(context) || /localhost|127\.0\.0\.1|:\d{4,5}/.test(link)) {
        // Terminal / Console
        svgInner = '<polyline points="4 17 10 11 4 5"></polyline><line x1="12" y1="19" x2="20" y2="19"></line>';
    } else if (/\b(code|git|github|gitlab|dev|api|json|regex|repo|script|npm|node|python|ts|js|rust|golang|query|sql|ide|snippet|compiler)\b/.test(context)) {
        // Code
        svgInner = '<polyline points="16 18 22 12 16 6"></polyline><polyline points="8 6 2 12 8 18"></polyline>';
    } else if (/\b(ai|gpt|chatgpt|claude|gemini|bot|llm|openai|prompt|chat|copilot|deepseek|anthropic|perplexity)\b/.test(context)) {
        // AI / Sparkle
        svgInner = '<path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z"></path>';
    } else if (/\b(design|color|palette|font|svg|icon|canvas|figma|photo|draw|art|css|gradient|brand|logo)\b/.test(context)) {
        // Design / Palette
        svgInner = '<circle cx="13.5" cy="6.5" r=".5" fill="currentColor"></circle><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"></circle><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"></circle><circle cx="6.5" cy="12.5" r=".5" fill="currentColor"></circle><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.9 0 1.7-.8 1.7-1.8 0-.5-.2-.9-.5-1.3-.3-.4-.5-.8-.5-1.3 0-1 1-1.8 2-1.8h2.3c3.9 0 7-3.1 7-7 0-5-4-9-9-9z"></path>';
    } else if (/\b(cloud|host|deploy|aws|vercel|docker|server|k8s|railway|cloudflare|net|vps|dns)\b/.test(context)) {
        // Cloud
        svgInner = '<path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"></path>';
    } else if (/\b(db|sql|database|mongo|postgres|redis|data|store|table|supabase)\b/.test(context)) {
        // Database
        svgInner = '<ellipse cx="12" cy="5" rx="9" ry="3"></ellipse><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"></path><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"></path>';
    } else if (/\b(doc|docs|wiki|book|read|spec|note|notion|guide|manual|cheat|learn)\b/.test(context)) {
        // Documentation / Notebook
        svgInner = '<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"></path><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"></path>';
    } else if (/\b(analytics|metric|chart|stat|speed|audit|graph|monitor|traffic|insights)\b/.test(context)) {
        // Analytics
        svgInner = '<line x1="18" y1="20" x2="18" y2="10"></line><line x1="12" y1="20" x2="12" y2="4"></line><line x1="6" y1="20" x2="6" y2="14"></line>';
    } else if (/\b(auth|key|lock|pass|secret|security|token|crypto|encrypt|shield|guard)\b/.test(context)) {
        // Security
        svgInner = '<rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path>';
    } else if (/\b(calc|math|convert|unit|format|compress|minify|tool|utility|generate|diff)\b/.test(context)) {
        // Classic Wrench Tool
        svgInner = '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"></path>';
    } else {
        // Universal App Grid
        svgInner = '<rect x="3" y="3" width="7" height="7" rx="1.5"></rect><rect x="14" y="3" width="7" height="7" rx="1.5"></rect><rect x="14" y="14" width="7" height="7" rx="1.5"></rect><rect x="3" y="14" width="7" height="7" rx="1.5"></rect>';
    }

    iconWrap.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${svgInner}</svg>`;

    return iconWrap;
}

function renderToolsDock(items) {
    if (!toolsDock || !dockItems) return;

    if (!items || items.length === 0) {
        toolsDock.style.display = 'none';
        dockItems.innerHTML = '';
        return;
    }

    // Deduplicate items by _id or link
    const seen = new Set();
    const unique = [];
    for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const id = item._id || item.link;
        if (!seen.has(id)) {
            seen.add(id);
            unique.push(item);
        }
    }

    if (unique.length === 0) {
        toolsDock.style.display = 'none';
        dockItems.innerHTML = '';
        return;
    }

    toolsDock.style.display = 'flex';
    dockItems.innerHTML = '';

    const fragment = document.createDocumentFragment();

    for (let i = 0; i < unique.length; i++) {
        const item = unique[i];
        const cleanDomain = getCleanDomain(item.domain, item.link);
        const title = item.title || cleanDomain || 'Tool';

        const dockLink = document.createElement('a');
        dockLink.className = 'dock-item';
        dockLink.href = item.link;
        dockLink.target = '_self';
        dockLink.rel = 'noopener';
        dockLink.setAttribute('aria-label', title);

        // Tooltip
        const tooltip = document.createElement('span');
        tooltip.className = 'dock-tooltip';
        tooltip.textContent = title;
        dockLink.appendChild(tooltip);

        // Website icon (or proper fallback icon)
        if (canLoadSiteIcon(cleanDomain)) {
            const img = document.createElement('img');
            img.className = 'dock-icon';
            img.alt = title;
            img.loading = 'lazy';

            attachSmartIcon(img, cleanDomain, item.link, () => {
                img.remove();
                if (!dockLink.querySelector('.dock-proper-icon')) {
                    const properIcon = createFallbackToolIcon(item);
                    dockLink.insertBefore(properIcon, tooltip);
                }
            });

            dockLink.appendChild(img);
        } else {
            const properIcon = createFallbackToolIcon(item);
            dockLink.insertBefore(properIcon, tooltip);
        }

        fragment.appendChild(dockLink);
    }

    dockItems.appendChild(fragment);
}

function showSetupState() {
    setBookmarkHeading('Quick Access');
    toggleViewBtn.style.display = 'none';
    if (toolsDock) toolsDock.style.display = 'none';
    bookmarkContainer.innerHTML = `
        <div class="empty-state">
            <h3>Connect Raindrop.io</h3>
            <p>Connect your Raindrop account to display your bookmarks directly on your new tab page.</p>
            <button id="setupPromptBtn" class="btn-primary">Connect Raindrop Token</button>
        </div>
    `;
    document.getElementById('setupPromptBtn')?.addEventListener('click', () => openModal('connectionsTab', true));
}

// 7. Toggle View Button ("Show all" <-> "Show homepage")
toggleViewBtn.addEventListener('click', () => {
    if (searchInput.value) {
        searchInput.value = '';
    }

    viewMode = (viewMode === 'homepage') ? 'all' : 'homepage';
    updateActiveView();
});

// 8. Search & Google Fallback (Optimized with single-pass filter)
function triggerWebSearch(query) {
    if (!query || !query.trim()) return;
    window.location.href = `https://www.google.com/search?q=${encodeURIComponent(query.trim())}`;
}

searchInput.addEventListener('input', (e) => {
    clearKeyboardSelection();
    const rawQuery = e.target.value;
    const query = rawQuery.trim().toLowerCase();

    if (!query) {
        updateActiveView();
        return;
    }

    // Zero-allocation search through pre-indexed searchPool
    const matches = searchPool.filter(item => item._searchStr.includes(query));

    setBookmarkHeading('Search results', matches.length);
    bookmarkContainer.innerHTML = '';

    if (matches.length === 0) {
        bookmarkContainer.innerHTML = `
            <div class="empty-state">
                <h3>No Bookmarks Found</h3>
                <p>No local bookmarks matching "<strong>${escapeHtml(rawQuery.trim())}</strong>"</p>
                <button class="btn-primary" id="googleSearchFallbackBtn">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="margin-right: 6px;">
                        <circle cx="11" cy="11" r="8"></circle>
                        <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
                    </svg>
                    Search on Google
                </button>
            </div>
        `;
        document.getElementById('googleSearchFallbackBtn')?.addEventListener('click', () => {
            triggerWebSearch(rawQuery.trim());
        });
        return;
    }

    const grid = document.createElement('div');
    grid.className = 'grid';
    const fragment = document.createDocumentFragment();
    for (let i = 0; i < matches.length; i++) {
        fragment.appendChild(createBookmarkCard(matches[i]));
    }
    grid.appendChild(fragment);
    bookmarkContainer.appendChild(grid);
});

// 9. Keyboard Navigation (Arrow Keys & Enter)
function clearKeyboardSelection() {
    keyboardSelectedIndex = -1;
    document.querySelectorAll('.bookmark-card.keyboard-selected').forEach(c => c.classList.remove('keyboard-selected'));
}

function setKeyboardSelection(index) {
    const cards = Array.from(document.querySelectorAll('.bookmark-card'));
    if (cards.length === 0) {
        keyboardSelectedIndex = -1;
        return;
    }

    cards.forEach(c => c.classList.remove('keyboard-selected'));

    if (index < 0) {
        keyboardSelectedIndex = -1;
        searchInput.focus();
        return;
    }

    keyboardSelectedIndex = Math.max(0, Math.min(index, cards.length - 1));
    const target = cards[keyboardSelectedIndex];
    target.classList.add('keyboard-selected');
    target.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

window.addEventListener('keydown', (e) => {
    // If modal is open, ignore global navigation keys
    if (modalBackdrop.classList.contains('active')) {
        if (e.key === 'Escape') closeModal();
        return;
    }

    if (e.target.closest?.("#googleTasksPanel, #googleNotesPanel, #notePreviewDialog, #deletionNotices")) return;

    // Quick focus search with '/'
    if (e.key === '/' && document.activeElement !== searchInput) {
        e.preventDefault();
        searchInput.focus();
        return;
    }

    // Arrow navigation
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
        const cards = Array.from(document.querySelectorAll('.bookmark-card'));
        if (cards.length > 0) {
            e.preventDefault();
            setKeyboardSelection(keyboardSelectedIndex + 1);
        }
        return;
    }

    if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
        const cards = Array.from(document.querySelectorAll('.bookmark-card'));
        if (cards.length > 0) {
            e.preventDefault();
            setKeyboardSelection(keyboardSelectedIndex - 1);
        }
        return;
    }

    // Enter key handling (Open selected card OR search Google)
    if (e.key === 'Enter') {
        const cards = Array.from(document.querySelectorAll('.bookmark-card'));

        // Case 1: A card is highlighted via arrow keys
        if (keyboardSelectedIndex >= 0 && cards[keyboardSelectedIndex]) {
            e.preventDefault();
            cards[keyboardSelectedIndex].click();
            return;
        }

        // Case 2: In search input with text
        if (document.activeElement === searchInput && searchInput.value.trim()) {
            e.preventDefault();
            const query = searchInput.value.trim();

            // If 1 card matches, open it directly
            if (cards.length === 1) {
                cards[0].click();
                return;
            }

            // If no matching bookmarks, search Google
            if (cards.length === 0) {
                triggerWebSearch(query);
                return;
            }

            // If multiple matches exist, default to opening the top result
            cards[0].click();
            return;
        }
    }

    // Escape clears search and resets selection
    if (e.key === 'Escape') {
        clearKeyboardSelection();
        if (searchInput.value) {
            searchInput.value = '';
            updateActiveView();
            searchInput.blur();
        }
    }
});

// 10. Tag Selector in Settings Modal
function createTagChip(name, count = 0) {
    const chip = document.createElement('button');
    const tag = name.toLowerCase();
    chip.type = 'button';
    chip.className = 'tag-chip';
    chip.dataset.tag = tag;
    chip.textContent = '#' + name;

    if (count > 0) {
        const badge = document.createElement('span');
        badge.className = 'tag-chip-count';
        badge.textContent = count;
        chip.append(badge);
    }

    setTagChipSelected(chip, pendingHomepageTags.has(tag));
    chip.addEventListener('click', () => {
        const selected = !pendingHomepageTags.has(tag);
        if (selected) pendingHomepageTags.add(tag);
        else pendingHomepageTags.delete(tag);
        setTagChipSelected(chip, selected);
        updateTagPicker();
        updatePreferenceSaveState();
    });
    return chip;
}

function setTagChipSelected(chip, selected) {
    chip.classList.toggle('active', selected);
    chip.setAttribute('aria-pressed', String(selected));
}

function renderTagChips(tagsList) {
    tagChipsContainer.innerHTML = '';
    if (!tagsList || tagsList.length === 0) {
        tagChipsContainer.innerHTML = '<div style="font-size: 0.8rem; opacity: 0.6; padding: 4px;">No tags found. Add one below!</div>';
        return;
    }

    const fragment = document.createDocumentFragment();
    for (const tag of tagsList) {
        fragment.appendChild(createTagChip(tag.name, tag.count));
    }

    tagChipsContainer.appendChild(fragment);
    updateTagPicker();
}

async function populateTagSelector(token) {
    tagChipsContainer.innerHTML = '<div style="font-size: 0.8rem; opacity: 0.6; padding: 4px;">Loading tags...</div>';

    // 1. Fetch tags from Raindrop API
    const apiTags = await fetchRaindropTags(token);

    // 2. Aggregate tags from API and local bookmarks
    const tagMap = new Map();

    apiTags.forEach(t => {
        if (t && t._id) {
            tagMap.set(t._id.toLowerCase(), { name: t._id, count: t.count || 0 });
        }
    });

    allBookmarks.forEach(b => {
        if (Array.isArray(b.tags)) {
            b.tags.forEach(t => {
                if (typeof t === 'string' && t.trim()) {
                    const lower = t.trim().toLowerCase();
                    if (!tagMap.has(lower)) {
                        tagMap.set(lower, { name: t.trim(), count: 1 });
                    }
                }
            });
        }
    });

    // 3. Make sure any active/pending homepage tag is in the list
    pendingHomepageTags.forEach(t => {
        const lower = t.toLowerCase();
        if (!tagMap.has(lower)) {
            tagMap.set(lower, { name: t, count: 0 });
        }
    });

    // Sort: active tags first, then by usage count descending
    const sorted = Array.from(tagMap.values()).sort((a, b) => {
        const aActive = pendingHomepageTags.has(a.name.toLowerCase()) ? 1 : 0;
        const bActive = pendingHomepageTags.has(b.name.toLowerCase()) ? 1 : 0;
        if (aActive !== bActive) return bActive - aActive;
        return (b.count || 0) - (a.count || 0);
    });

    renderTagChips(sorted);
}

function handleAddCustomTag() {
    if (!customTagInput) return;
    const raw = customTagInput.value.trim().replace(/^#/, '');
    if (!raw) return;
    const lower = raw.toLowerCase();

    pendingHomepageTags.add(lower);

    const existing = [...tagChipsContainer.querySelectorAll('.tag-chip')]
        .find(chip => chip.dataset.tag === lower);
    const chip = existing || createTagChip(raw);
    if (!existing) tagChipsContainer.prepend(chip);
    setTagChipSelected(chip, true);
    chip.scrollIntoView({ block: 'nearest' });

    customTagInput.value = '';
    updateTagPicker();
    updatePreferenceSaveState();
}

addCustomTagBtn?.addEventListener('click', handleAddCustomTag);
customTagInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
        e.preventDefault();
        handleAddCustomTag();
    }
});

// 11. Settings tabs and preferences
const settingsTabs = [...modalBackdrop.querySelectorAll('[role="tab"]')];
const preferenceActions = document.getElementById('preferenceActions');
const preferenceFields = [glassToneChoices, timeFormatChoices, dockPositionSelect, wallpaperSourceChoices, ...Object.values(dashboardFields)];
const raindropSetup = document.getElementById('raindropSetup');
const raindropSetupToggle = document.getElementById('raindropSetupToggle');
const raindropConnectBtn = document.getElementById('raindropConnectBtn');
const raindropConnectionStatus = document.getElementById('raindropConnectionStatus');
const raindropFeedback = document.getElementById('raindropConnectionFeedback');
let savedPreferencesSignature;
let settingsOpener;

function activateSettingsTab(tab, focus = false) {
    for (const item of settingsTabs) {
        const selected = item === tab;
        item.setAttribute('aria-selected', String(selected));
        item.tabIndex = selected ? 0 : -1;
        document.getElementById(item.getAttribute('aria-controls')).hidden = !selected;
    }
    preferenceActions.hidden = tab.id === 'connectionsTab';
    modalBackdrop.querySelector('.modal-body').scrollTop = 0;
    if (focus) tab.focus();
}

for (const tab of settingsTabs) {
    tab.addEventListener('click', () => activateSettingsTab(tab));
    tab.addEventListener('keydown', (event) => {
        const index = settingsTabs.indexOf(tab);
        const last = settingsTabs.length - 1;
        const next = { ArrowLeft: index === 0 ? last : index - 1,
            ArrowRight: index === last ? 0 : index + 1, Home: 0, End: last }[event.key];
        if (next === undefined) return;
        event.preventDefault();
        activateSettingsTab(settingsTabs[next], true);
    });
}

function preferencesSignature() {
    return JSON.stringify([
        ...preferenceFields.map(readPreferenceField),
        [...pendingHomepageTags].sort()
    ]);
}

function updatePreferenceSaveState() {
    modalSaveBtn.disabled = preferencesSignature() === savedPreferencesSignature;
}

for (const field of preferenceFields) field.addEventListener('input', updatePreferenceSaveState);
glassToneChoices.addEventListener('input', () => {
    document.documentElement.dataset.theme = readPreferenceField(glassToneChoices);
});

function updateTagPicker() {
    const query = customTagInput.value.trim().replace(/^#/, '').toLowerCase();
    for (const chip of tagChipsContainer.querySelectorAll('.tag-chip')) {
        chip.hidden = !chip.dataset.tag.includes(query);
    }
    document.getElementById('selectedTagCount').textContent = `${pendingHomepageTags.size} selected`;
}

function setRaindropSetup(open) {
    raindropSetup.hidden = !open;
    raindropSetupToggle.setAttribute('aria-expanded', String(open));
    raindropSetupToggle.textContent = open ? 'Cancel' : 'Connect';
}

function showRaindropConnection(connected) {
    raindropConnectionStatus.textContent = connected ? 'Connected' : 'Disconnected';
    raindropConnectionStatus.dataset.connected = String(connected);
    disconnectBtn.hidden = !connected;
    raindropSetupToggle.hidden = connected;
    setRaindropSetup(false);
}

raindropSetupToggle.addEventListener('click', () => {
    setRaindropSetup(raindropSetup.hidden);
    if (!raindropSetup.hidden) tokenInput.focus();
});

customTagInput.addEventListener('input', updateTagPicker);
async function openModal(tabId = 'appearanceTab', showRaindropSetup = false) {
    settingsOpener = document.activeElement;
    await dashboardPreferencesReady;
    for (const [name, field] of Object.entries(dashboardFields)) {
        writePreferenceField(field, dashboardPreferences[name]);
    }
    wallpaperDimmingValue.value = dashboardPreferences.wallpaperDimming + '%';
    const data = await getStoredData([
        STORAGE_KEYS.TOKEN,
        STORAGE_KEYS.GLASS_THEME,
        STORAGE_KEYS.TIME_FORMAT,
        STORAGE_KEYS.DOCK_POSITION,
        STORAGE_KEYS.CUSTOM_BG,
        STORAGE_KEYS.CUSTOM_BG_NAME,
        commonsWallpaper.enabledKey,
        STORAGE_KEYS.LOCAL_WALLPAPER_MODE,
        STORAGE_KEYS.HOMEPAGE_TAGS
    ]);

    const token = data[STORAGE_KEYS.TOKEN] || '';
    tokenInput.value = '';
    raindropFeedback.textContent = '';
    writePreferenceField(glassToneChoices, data[STORAGE_KEYS.GLASS_THEME] || 'dark');
    writePreferenceField(timeFormatChoices, data[STORAGE_KEYS.TIME_FORMAT] || '24');
    writePreferenceField(wallpaperSourceChoices, data[commonsWallpaper.enabledKey] ? 'wikimedia'
        : data[STORAGE_KEYS.LOCAL_WALLPAPER_MODE] || (data[STORAGE_KEYS.CUSTOM_BG] ? 'custom' : 'system'));
    dockPositionSelect.value = data[STORAGE_KEYS.DOCK_POSITION] || 'bottom';
    showRaindropConnection(Boolean(token));

    customBgDataUrl = data[STORAGE_KEYS.CUSTOM_BG] || '';
    customBgName = data[STORAGE_KEYS.CUSTOM_BG_NAME] || '';
    updateCustomBgUI();

    // Initialize tags
    if (Array.isArray(data[STORAGE_KEYS.HOMEPAGE_TAGS]) && data[STORAGE_KEYS.HOMEPAGE_TAGS].length > 0) {
        homepageTags = data[STORAGE_KEYS.HOMEPAGE_TAGS];
    } else {
        homepageTags = ['homepage'];
    }
    pendingHomepageTags = new Set(homepageTags.map(t => t.toLowerCase()));

    customTagInput.value = '';
    updateTagPicker();
    populateTagSelector(token);
    savedPreferencesSignature = preferencesSignature();
    updatePreferenceSaveState();

    modalBackdrop.classList.add('active');
    activateSettingsTab(document.getElementById(tabId), true);
    if (showRaindropSetup && !token) {
        setRaindropSetup(true);
        tokenInput.focus();
    }
}

function closeModal() {
    applyWallpaperDimming(dashboardPreferences.wallpaperDimming);
    document.documentElement.dataset.theme = glassTone;
    modalBackdrop.classList.remove('active');
    (settingsOpener?.isConnected ? settingsOpener : settingsFab).focus();
}

settingsFab.addEventListener('click', () => openModal());
document.getElementById('settingsCloseBtn').addEventListener('click', closeModal);
modalCloseBtn.addEventListener('click', closeModal);
modalBackdrop.addEventListener('keydown', (event) => {
    if (event.key !== 'Tab') return;
    const controls = [...modalBackdrop.querySelectorAll('button, input, select, a[href]')]
        .filter(control => !control.disabled && control.tabIndex >= 0 && control.getClientRects().length &&
            (control.type !== 'radio' || control.checked));
    const boundary = event.shiftKey ? controls[0] : controls.at(-1);
    if (document.activeElement !== boundary) return;
    event.preventDefault();
    (event.shiftKey ? controls.at(-1) : controls[0])?.focus();
});
modalBackdrop.addEventListener('click', (e) => {
    if (e.target === modalBackdrop) closeModal();
});

modalSaveBtn.addEventListener('click', async () => {
    modalSaveBtn.disabled = true;
    const wallpaperSource = readPreferenceField(wallpaperSourceChoices);
    const wallpaperSaveError = document.getElementById('wallpaperSaveError');
    wallpaperSaveError.hidden = true;
    try {
        await chrome.storage.local.set({
            [commonsWallpaper.enabledKey]: wallpaperSource === 'wikimedia',
            ...(wallpaperSource === 'wikimedia' ? {} : { [STORAGE_KEYS.LOCAL_WALLPAPER_MODE]: wallpaperSource })
        });
    } catch (error) {
        updatePreferenceSaveState();
        wallpaperSaveError.textContent = `Could not save wallpaper source: ${error.message}`;
        wallpaperSaveError.hidden = false;
        return;
    }
    const selectedTone = readPreferenceField(glassToneChoices);
    const selectedFormat = readPreferenceField(timeFormatChoices);
    const selectedDockPos = dockPositionSelect.value;

    setGlassTone(selectedTone);
    setTimeFormat(selectedFormat);
    setDockPosition(selectedDockPos);

    // Save selected homepage tags
    const newTags = Array.from(pendingHomepageTags).filter(Boolean);
    const finalTags = newTags.length > 0 ? newTags : ['homepage'];
    const tagsChanged = JSON.stringify(finalTags) !== JSON.stringify(homepageTags);

    const previousDefaultView = dashboardPreferences.bookmarkView;
    const preferences = applyDashboardPreferences({
        density: readPreferenceField(dashboardFields.density),
        bookmarkView: readPreferenceField(dashboardFields.bookmarkView),
        tasksVisibility: dashboardFields.tasksVisibility.value,
        notesVisibility: dashboardFields.notesVisibility.value,
        tasksListMode: dashboardFields.tasksListMode.value,
        notesListMode: dashboardFields.notesListMode.value,
        completedTasks: dashboardFields.completedTasks.value,
        wallpaperDimming: dashboardFields.wallpaperDimming.valueAsNumber
    });
    const defaultViewChanged = preferences.bookmarkView !== previousDefaultView;
    if (defaultViewChanged) viewMode = preferences.bookmarkView;

    homepageTags = finalTags;
    await setStoredData({
        [STORAGE_KEYS.HOMEPAGE_TAGS]: homepageTags,
        [STORAGE_KEYS.DASHBOARD]: preferences
    });

    const stored = await getStoredData([STORAGE_KEYS.TOKEN]);
    const token = stored[STORAGE_KEYS.TOKEN] || '';

    if (tagsChanged) {
        // Token didn't change, but tags did: re-filter immediately and pull any new tag bookmarks
        homepageBookmarks = allBookmarks.filter(isHomepageBookmark);
        updateSearchPool();
        updateActiveView();

        await setStoredData({ [STORAGE_KEYS.HOMEPAGE_CACHE]: homepageBookmarks });

        if (token) {
            fetchHomepageTaggedBookmarks(token, homepageTags).then(async (newTaggedItems) => {
                if (newTaggedItems && newTaggedItems.length > 0) {
                    const bookmarkMap = new Map();
                    allBookmarks.forEach(item => bookmarkMap.set(item._id, item));
                    newTaggedItems.forEach(item => bookmarkMap.set(item._id, item));
                    allBookmarks = Array.from(bookmarkMap.values());
                    homepageBookmarks = allBookmarks.filter(isHomepageBookmark);
                    toolsBookmarks = allBookmarks.filter(isToolsBookmark);
                    updateSearchPool();
                    await setStoredData({
                        [STORAGE_KEYS.HOMEPAGE_CACHE]: homepageBookmarks,
                        [STORAGE_KEYS.ALL_CACHE]: allBookmarks,
                        [STORAGE_KEYS.TOOLS_CACHE]: toolsBookmarks
                    });
                    renderToolsDock(toolsBookmarks);
                    if (viewMode === 'homepage' && !searchInput.value) {
                        renderHomepageView();
                    }
                }
            });
        }
    } else if (defaultViewChanged && token && !searchInput.value) {
        updateActiveView();
    }

    closeModal();
});

raindropConnectBtn.addEventListener('click', async () => {
    const token = tokenInput.value.trim();
    if (!token) {
        raindropFeedback.textContent = 'Enter your Raindrop test token.';
        tokenInput.focus();
        return;
    }

    raindropConnectBtn.disabled = true;
    raindropFeedback.textContent = 'Connecting…';
    try {
        const [fetchedCols, fetchedAll, fetchedHome, fetchedTools] = await Promise.all([
            fetchCollections(token),
            fetchAllLibraryBookmarks(token),
            fetchHomepageTaggedBookmarks(token, homepageTags),
            fetchToolsTaggedBookmarks(token)
        ]);

        collections = fetchedCols;

        const bookmarkMap = new Map();
        fetchedAll.forEach(item => bookmarkMap.set(item._id, item));
        fetchedHome.forEach(item => bookmarkMap.set(item._id, item));
        fetchedTools.forEach(item => bookmarkMap.set(item._id, item));
        allBookmarks = Array.from(bookmarkMap.values());

        homepageBookmarks = allBookmarks.filter(isHomepageBookmark);
        toolsBookmarks = allBookmarks.filter(isToolsBookmark);
        fetchedTools.forEach(item => {
            if (!toolsBookmarks.some(b => b._id === item._id)) {
                toolsBookmarks.push(item);
            }
        });

        updateSearchPool();

        await setStoredData({
            [STORAGE_KEYS.TOKEN]: token,
            [STORAGE_KEYS.HOMEPAGE_CACHE]: homepageBookmarks,
            [STORAGE_KEYS.ALL_CACHE]: allBookmarks,
            [STORAGE_KEYS.TOOLS_CACHE]: toolsBookmarks,
            [STORAGE_KEYS.COLLECTIONS_CACHE]: collections,
            [STORAGE_KEYS.CACHE_TIME]: Date.now()
        });

        renderToolsDock(toolsBookmarks);
        viewMode = dashboardPreferences.bookmarkView;
        updateActiveView();
        tokenInput.value = '';
        showRaindropConnection(true);
        raindropFeedback.textContent = '';
        populateTagSelector(token);
        disconnectBtn.focus();
    } catch (error) {
        raindropFeedback.textContent = `Connection failed: ${error.message}`;
    } finally {
        raindropConnectBtn.disabled = false;
    }
});
disconnectBtn.addEventListener('click', async () => {
    if (confirm('Disconnect Raindrop.io from BroHome?')) {
        await chrome.storage.local.remove([
            STORAGE_KEYS.TOKEN,
            STORAGE_KEYS.HOMEPAGE_CACHE,
            STORAGE_KEYS.ALL_CACHE,
            STORAGE_KEYS.TOOLS_CACHE,
            STORAGE_KEYS.COLLECTIONS_CACHE,
            STORAGE_KEYS.CACHE_TIME
        ]);
        homepageBookmarks = [];
        allBookmarks = [];
        toolsBookmarks = [];
        collections = [];
        searchPool = [];
        renderToolsDock([]);
        showSetupState();
        showRaindropConnection(false);
        tokenInput.value = '';
        raindropFeedback.textContent = '';
        raindropSetupToggle.focus();
    }
});

// Refresh / Sync button
refreshBtn.addEventListener('click', async () => {
    refreshBtn.disabled = true;
    try {
        const stored = await getStoredData([STORAGE_KEYS.TOKEN]);
        const token = stored[STORAGE_KEYS.TOKEN];
        if (!token) {
            await openModal('connectionsTab', true);
            return;
        }

        refreshBtn.setAttribute('data-syncing', '');
        const [fetchedCols, fetchedAll, fetchedHome, fetchedTools] = await Promise.all([
            fetchCollections(token),
            fetchAllLibraryBookmarks(token),
            fetchHomepageTaggedBookmarks(token, homepageTags),
            fetchToolsTaggedBookmarks(token)
        ]);

        collections = fetchedCols;

        const bookmarkMap = new Map();
        fetchedAll.forEach(item => bookmarkMap.set(item._id, item));
        fetchedHome.forEach(item => bookmarkMap.set(item._id, item));
        fetchedTools.forEach(item => bookmarkMap.set(item._id, item));
        allBookmarks = Array.from(bookmarkMap.values());

        homepageBookmarks = allBookmarks.filter(isHomepageBookmark);
        toolsBookmarks = allBookmarks.filter(isToolsBookmark);
        fetchedTools.forEach(item => {
            if (!toolsBookmarks.some(b => b._id === item._id)) {
                toolsBookmarks.push(item);
            }
        });

        updateSearchPool();

        await setStoredData({
            [STORAGE_KEYS.HOMEPAGE_CACHE]: homepageBookmarks,
            [STORAGE_KEYS.ALL_CACHE]: allBookmarks,
            [STORAGE_KEYS.TOOLS_CACHE]: toolsBookmarks,
            [STORAGE_KEYS.COLLECTIONS_CACHE]: collections,
            [STORAGE_KEYS.CACHE_TIME]: Date.now()
        });

        renderToolsDock(toolsBookmarks);

        if (!searchInput.value) {
            updateActiveView();
        }
    } catch (err) {
        alert(`Refresh failed: ${err.message}`);
    } finally {
        refreshBtn.removeAttribute('data-syncing');
        refreshBtn.disabled = false;
    }
});

// 12. Background Switcher & Local Custom Background
function updateCustomBgUI() {
    const selected = readPreferenceField(wallpaperSourceChoices);
    document.getElementById('systemWallpaperSettings').hidden = selected !== 'system';
    document.getElementById('customWallpaperSettings').hidden = selected !== 'custom';
    document.getElementById('commonsWallpaperSettings').hidden = selected !== 'wikimedia';
    customWallpaperStatus.textContent = customBgName || 'Choose an image from this device.';
    retryWallpaperBtn.hidden = !commonsWallpaperEnabled || (Boolean(commonsWallpaperUrl) && !wallpaperError);
    commonsWallpaperCredit.hidden = !commonsWallpaperEnabled || !commonsWallpaperUrl;
    wallpaperInfoBtn.hidden = commonsWallpaperCredit.hidden;
    if (wallpaperInfoBtn.hidden) wallpaperInfo.hidePopover();
    prevBgBtn.disabled = commonsWallpaperEnabled || localWallpaperMode === 'custom';
    nextBgBtn.disabled = prevBgBtn.disabled;
    if (commonsWallpaperEnabled) {
        customBgStatus.textContent = commonsWallpaperUrl
            ? 'Using Wikimedia Commons Picture of the Day'
            : 'Using your current background until a Wikimedia image is available';
        resetBgBtn.style.display = customBgDataUrl ? 'inline-block' : 'none';
    } else if (customBgDataUrl) {
        customBgStatus.textContent = `Active: ${customBgName || 'Custom local image'}`;
        resetBgBtn.style.display = 'inline-block';
    } else {
        customBgStatus.textContent = 'Using built-in wallpapers';
        resetBgBtn.style.display = 'none';
    }
    if (!commonsWallpaperEnabled) customBgStatus.textContent = 'Save to enable the daily wallpaper.';
    else if (wallpaperError) customBgStatus.textContent = wallpaperError;
}

wallpaperSourceChoices.addEventListener('input', updateCustomBgUI);

async function renderCommonsWallpaper() {
    const render = ++commonsWallpaperRender;
    if (!commonsWallpaperEnabled) {
        const image = localWallpaperMode === 'custom' ? customBgDataUrl : '';
        document.body.style.backgroundImage = `url('${image || BACKGROUNDS[currentBgIndex]}')`;
        if (commonsWallpaperUrl) URL.revokeObjectURL(commonsWallpaperUrl);
        commonsWallpaperUrl = '';
        updateCustomBgUI();
        return;
    }
    updateCustomBgUI();

    const cache = await caches.open(commonsWallpaper.cacheName);
    const entry = await cache.match(commonsWallpaper.cacheUrl);
    if (!entry) return;
    const image = await entry.blob();
    if (render !== commonsWallpaperRender) return;
    const objectUrl = URL.createObjectURL(image);
    document.body.style.backgroundImage = `url('${objectUrl}')`;
    if (commonsWallpaperUrl) URL.revokeObjectURL(commonsWallpaperUrl);
    commonsWallpaperUrl = objectUrl;

    const artistMarkup = document.createElement('template');
    artistMarkup.innerHTML = decodeURIComponent(entry.headers.get('X-BroHome-Artist') || '');
    const artist = artistMarkup.content.textContent.trim();
    const license = decodeURIComponent(entry.headers.get('X-BroHome-License') || '');
    commonsWallpaperCredit.href = entry.headers.get('X-BroHome-Source');
    commonsWallpaperCredit.textContent = [artist, license, 'Wikimedia Commons'].filter(Boolean).join(' · ');
    homepageWallpaperCredit.href = commonsWallpaperCredit.href;
    homepageWallpaperCredit.textContent = commonsWallpaperCredit.textContent;
    updateCustomBgUI();
}

async function loadCommonsWallpaper() {
    await renderCommonsWallpaper().catch(console.warn);
    if (commonsWallpaperEnabled) {
        void requestCommonsWallpaper(false);
    }
}

async function requestCommonsWallpaper(retry) {
    const message = { type: 'brohome-refresh-commons-wallpaper', retry };
    try {
        const result = await chrome.runtime.sendMessage(message).catch(() =>
            chrome.runtime.sendMessage({ ...message, retry: false })
        );
        wallpaperError = result?.error ? `Wikimedia refresh failed. ${result.error}` : '';
    } catch (error) {
        wallpaperError = `Could not reach BroHome’s background service. ${error.message}`;
    }
    updateCustomBgUI();
}

retryWallpaperBtn.addEventListener('click', async () => {
    retryWallpaperBtn.disabled = true;
    try {
        await requestCommonsWallpaper(true);
        await renderCommonsWallpaper();
    } catch (error) {
        console.warn('Could not retry Wikimedia wallpaper.', error);
    } finally {
        retryWallpaperBtn.disabled = false;
    }
});

chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes[commonsWallpaper.enabledKey] || changes[STORAGE_KEYS.LOCAL_WALLPAPER_MODE]) {
        if (changes[commonsWallpaper.enabledKey]) {
            commonsWallpaperEnabled = Boolean(changes[commonsWallpaper.enabledKey].newValue);
        }
        if (changes[STORAGE_KEYS.LOCAL_WALLPAPER_MODE]) {
            localWallpaperMode = changes[STORAGE_KEYS.LOCAL_WALLPAPER_MODE].newValue;
        }
        void loadCommonsWallpaper();
    } else if (changes[commonsWallpaper.updatedKey] && commonsWallpaperEnabled) {
        void renderCommonsWallpaper().catch(console.warn);
    }
});

function applyCustomBackground(dataUrl, fileName) {
    customBgDataUrl = dataUrl;
    customBgName = fileName || 'Custom local image';
    if (!commonsWallpaperUrl && localWallpaperMode === 'custom') document.body.style.backgroundImage = `url('${dataUrl}')`;
    updateCustomBgUI();
}

function clearCustomBackground() {
    customBgDataUrl = '';
    customBgName = '';
    chrome.storage.local.remove([STORAGE_KEYS.CUSTOM_BG, STORAGE_KEYS.CUSTOM_BG_NAME]);
    if (!commonsWallpaperUrl) setBackground(currentBgIndex);
    updateCustomBgUI();
}

function setBackground(index) {
    currentBgIndex = (index + BACKGROUNDS.length) % BACKGROUNDS.length;
    document.body.style.backgroundImage = `url('${BACKGROUNDS[currentBgIndex]}')`;
    chrome.storage.local.set({ [STORAGE_KEYS.BG_INDEX]: currentBgIndex });
}

function compressImageDataUrl(dataUrl, maxDim = 2560, quality = 0.88) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
            let { width, height } = img;
            if (width > maxDim || height > maxDim) {
                const ratio = Math.min(maxDim / width, maxDim / height);
                width = Math.round(width * ratio);
                height = Math.round(height * ratio);
            }
            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            if (!ctx) {
                reject(new Error('Canvas unavailable'));
                return;
            }
            ctx.drawImage(img, 0, 0, width, height);
            const webpUrl = canvas.toDataURL('image/webp', quality);
            resolve(webpUrl.startsWith('data:image/webp') ? webpUrl : canvas.toDataURL('image/jpeg', quality));
        };
        img.onerror = () => reject(new Error('Failed to decode image'));
        img.src = dataUrl;
    });
}

chooseBgBtn?.addEventListener('click', () => {
    customBgInput?.click();
});

resetBgBtn?.addEventListener('click', () => {
    clearCustomBackground();
});

customBgInput?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    customBgInput.value = '';
    if (!file) return;

    if (!file.type.startsWith('image/')) {
        customWallpaperStatus.textContent = 'Please select a valid image file.';
        return;
    }

    const reader = new FileReader();
    reader.onload = async () => {
        try {
            let finalDataUrl = reader.result;
            const isAnimatedOrVector = file.type === 'image/gif' || file.type === 'image/svg+xml';
            if (!isAnimatedOrVector && file.size > 2 * 1024 * 1024) {
                finalDataUrl = await compressImageDataUrl(finalDataUrl);
            }

            chrome.storage.local.set(
                {
                    [STORAGE_KEYS.CUSTOM_BG]: finalDataUrl,
                    [STORAGE_KEYS.CUSTOM_BG_NAME]: file.name
                },
                () => {
                    if (chrome.runtime.lastError) {
                        customWallpaperStatus.textContent = `Could not save image: ${chrome.runtime.lastError.message}`;
                        return;
                    }
                    applyCustomBackground(finalDataUrl, file.name);
                }
            );
        } catch (err) {
            customWallpaperStatus.textContent = `Failed to load image: ${err.message}`;
        }
    };
    reader.onerror = () => { customWallpaperStatus.textContent = 'Failed to read the selected file.'; };
    reader.readAsDataURL(file);
});

prevBgBtn?.addEventListener('click', () => {
    setBackground(currentBgIndex - 1);
});

nextBgBtn?.addEventListener('click', () => {
    setBackground(currentBgIndex + 1);
});

// 13. Initialize
async function init() {
    viewMode = (await dashboardPreferencesReady).bookmarkView;
    const stored = await getStoredData([
        STORAGE_KEYS.TOKEN,
        STORAGE_KEYS.HOMEPAGE_CACHE,
        STORAGE_KEYS.ALL_CACHE,
        STORAGE_KEYS.TOOLS_CACHE,
        STORAGE_KEYS.COLLECTIONS_CACHE,
        STORAGE_KEYS.BG_INDEX,
        commonsWallpaper.enabledKey,
        STORAGE_KEYS.LOCAL_WALLPAPER_MODE,
        STORAGE_KEYS.CUSTOM_BG,
        STORAGE_KEYS.CUSTOM_BG_NAME,
        STORAGE_KEYS.GLASS_THEME,
        STORAGE_KEYS.TIME_FORMAT,
        STORAGE_KEYS.DOCK_POSITION,
        STORAGE_KEYS.HOMEPAGE_TAGS
    ]);

    // Restore Theme & Time Format
    if (stored[STORAGE_KEYS.GLASS_THEME]) {
        setGlassTone(stored[STORAGE_KEYS.GLASS_THEME]);
    } else {
        setGlassTone('dark');
    }

    if (stored[STORAGE_KEYS.TIME_FORMAT]) {
        timeFormat = stored[STORAGE_KEYS.TIME_FORMAT];
    }
    updateClock();

    // Restore Dock Position
    if (stored[STORAGE_KEYS.DOCK_POSITION]) {
        setDockPosition(stored[STORAGE_KEYS.DOCK_POSITION]);
    } else {
        setDockPosition('bottom');
    }

    // Restore Homepage Tags
    if (Array.isArray(stored[STORAGE_KEYS.HOMEPAGE_TAGS]) && stored[STORAGE_KEYS.HOMEPAGE_TAGS].length > 0) {
        homepageTags = stored[STORAGE_KEYS.HOMEPAGE_TAGS];
    } else {
        homepageTags = ['homepage'];
    }

    // Restore saved background (custom local image takes precedence)
    if (typeof stored[STORAGE_KEYS.BG_INDEX] === 'number') {
        currentBgIndex = (stored[STORAGE_KEYS.BG_INDEX] + BACKGROUNDS.length) % BACKGROUNDS.length;
    }
    localWallpaperMode = stored[STORAGE_KEYS.LOCAL_WALLPAPER_MODE] || (stored[STORAGE_KEYS.CUSTOM_BG] ? 'custom' : 'system');
    if (stored[STORAGE_KEYS.CUSTOM_BG]) {
        applyCustomBackground(stored[STORAGE_KEYS.CUSTOM_BG], stored[STORAGE_KEYS.CUSTOM_BG_NAME]);
    } else {
        setBackground(currentBgIndex);
    }

    commonsWallpaperEnabled = Boolean(stored[commonsWallpaper.enabledKey]);
    void loadCommonsWallpaper();

    // Preload wallpapers in idle/background for zero-flicker cycling
    preloadWallpapers();

    const token = stored[STORAGE_KEYS.TOKEN];
    if (!token) {
        showSetupState();
        return;
    }

    // 1. Instant Cache Render
    if (stored[STORAGE_KEYS.HOMEPAGE_CACHE]) {
        homepageBookmarks = stored[STORAGE_KEYS.HOMEPAGE_CACHE].filter(isHomepageBookmark);
    }
    if (stored[STORAGE_KEYS.ALL_CACHE]) {
        allBookmarks = stored[STORAGE_KEYS.ALL_CACHE];
    }
    if (stored[STORAGE_KEYS.TOOLS_CACHE]) {
        toolsBookmarks = stored[STORAGE_KEYS.TOOLS_CACHE];
    } else if (allBookmarks.length > 0) {
        toolsBookmarks = allBookmarks.filter(isToolsBookmark);
    }
    if (stored[STORAGE_KEYS.COLLECTIONS_CACHE]) {
        collections = stored[STORAGE_KEYS.COLLECTIONS_CACHE];
    }

    updateSearchPool();
    renderToolsDock(toolsBookmarks);

    if (homepageBookmarks.length > 0 || allBookmarks.length > 0) {
        updateActiveView();
    } else {
        bookmarkContainer.innerHTML = '<div class="spinner"></div>';
    }

    // 2. Background Revalidation
    try {
        const [fetchedCols, fetchedAll, fetchedHome, fetchedTools] = await Promise.all([
            fetchCollections(token),
            fetchAllLibraryBookmarks(token),
            fetchHomepageTaggedBookmarks(token, homepageTags),
            fetchToolsTaggedBookmarks(token)
        ]);

        collections = fetchedCols;

        const bookmarkMap = new Map();
        fetchedAll.forEach(item => bookmarkMap.set(item._id, item));
        fetchedHome.forEach(item => bookmarkMap.set(item._id, item));
        fetchedTools.forEach(item => bookmarkMap.set(item._id, item));
        allBookmarks = Array.from(bookmarkMap.values());

        homepageBookmarks = allBookmarks.filter(isHomepageBookmark);
        toolsBookmarks = allBookmarks.filter(isToolsBookmark);
        fetchedTools.forEach(item => {
            if (!toolsBookmarks.some(b => b._id === item._id)) {
                toolsBookmarks.push(item);
            }
        });

        updateSearchPool();

        await setStoredData({
            [STORAGE_KEYS.HOMEPAGE_CACHE]: homepageBookmarks,
            [STORAGE_KEYS.ALL_CACHE]: allBookmarks,
            [STORAGE_KEYS.TOOLS_CACHE]: toolsBookmarks,
            [STORAGE_KEYS.COLLECTIONS_CACHE]: collections,
            [STORAGE_KEYS.CACHE_TIME]: Date.now()
        });

        renderToolsDock(toolsBookmarks);

        if (!searchInput.value) {
            updateActiveView();
        }
    } catch (err) {
        if (homepageBookmarks.length === 0 && allBookmarks.length === 0) {
            bookmarkContainer.innerHTML = `
                <div class="empty-state">
                    <h3>Connection Error</h3>
                    <p>${escapeHtml(err.message)}</p>
                    <button class="btn-primary" id="retryBtn">Open Settings</button>
                </div>
            `;
            document.getElementById('retryBtn')?.addEventListener('click', () => openModal('connectionsTab'));
        }
    }
}

init();
