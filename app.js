// BroHome - Optimized Raindrop.io Homepage, Grouped Collections, Keyboard Nav, Custom Tags & Web Search

const STORAGE_KEYS = {
    TOKEN: 'raindrop_token',
    HOMEPAGE_CACHE: 'raindrop_homepage_cache',
    ALL_CACHE: 'raindrop_all_cache',
    TOOLS_CACHE: 'raindrop_tools_cache',
    COLLECTIONS_CACHE: 'raindrop_collections_cache',
    CACHE_TIME: 'raindrop_cache_time',
    BG_INDEX: 'current_bg_index',
    GLASS_THEME: 'glass_theme',
    TIME_FORMAT: 'time_format',
    HOMEPAGE_TAGS: 'homepage_tags',
    DOCK_POSITION: 'dock_position'
};

const BACKGROUNDS = [
    'assets/background.webp',
    'assets/background-2.webp',
    'assets/background-3.webp',
    'assets/background-4.webp'
];

// State
let homepageBookmarks = [];
let allBookmarks = [];
let toolsBookmarks = [];
let collections = [];
let searchPool = []; // Precomputed search pool for 0-allocation keystroke search
let viewMode = 'homepage'; // 'homepage' | 'all'
let currentBgIndex = 0;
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
const toggleViewText = document.getElementById('toggleViewText');
const sectionTitleEl = document.querySelector('.section-title');
const settingsFab = document.getElementById('settingsFab');
const prevBgBtn = document.getElementById('prevBgBtn');
const nextBgBtn = document.getElementById('nextBgBtn');
const modalBackdrop = document.getElementById('modalBackdrop');
const modalCloseBtn = document.getElementById('modalCloseBtn');
const modalSaveBtn = document.getElementById('modalSaveBtn');
const disconnectBtn = document.getElementById('disconnectBtn');
const tokenInput = document.getElementById('tokenInput');
const glassToneSelect = document.getElementById('glassToneSelect');
const timeFormatSelect = document.getElementById('timeFormatSelect');
const dockPositionSelect = document.getElementById('dockPositionSelect');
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

// 4. Raindrop API Helpers
async function fetchCollections(token) {
    if (!token) return [];
    try {
        const [rootRes, childRes] = await Promise.allSettled([
            fetch('https://api.raindrop.io/rest/v1/collections', {
                headers: { 'Authorization': `Bearer ${token}` }
            }),
            fetch('https://api.raindrop.io/rest/v1/collections/childrens', {
                headers: { 'Authorization': `Bearer ${token}` }
            })
        ]);

        let colList = [];
        if (rootRes.status === 'fulfilled' && rootRes.value.ok) {
            const data = await rootRes.value.json();
            if (data.items) colList.push(...data.items);
        }
        if (childRes.status === 'fulfilled' && childRes.value.ok) {
            const data = await childRes.value.json();
            if (data.items) colList.push(...data.items);
        }
        return colList;
    } catch (e) {
        console.error('Failed to fetch collections:', e);
        return [];
    }
}

async function fetchRaindropTags(token) {
    if (!token) return [];
    try {
        const res = await fetch('https://api.raindrop.io/rest/v1/tags', {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        if (!res.ok) return [];
        const data = await res.json();
        return data.items || [];
    } catch (e) {
        console.error('Failed to fetch tags:', e);
        return [];
    }
}

async function fetchHomepageTaggedBookmarks(token, tags = homepageTags) {
    const targetTags = (tags && tags.length > 0) ? tags : ['homepage'];
    try {
        const results = await Promise.allSettled(
            targetTags.map(tag => {
                const cleanTag = tag.trim().replace(/^#/, '');
                const url = `https://api.raindrop.io/rest/v1/raindrops/0?search=${encodeURIComponent('#' + cleanTag)}&perpage=50&sort=-created`;
                return fetch(url, { headers: { 'Authorization': `Bearer ${token}` } })
                    .then(r => r.ok ? r.json() : { items: [] });
            })
        );

        const items = [];
        results.forEach(r => {
            if (r.status === 'fulfilled' && r.value.items) {
                items.push(...r.value.items);
            }
        });
        return items;
    } catch (e) {
        console.error('Failed to fetch tagged bookmarks:', e);
        return [];
    }
}

async function fetchToolsTaggedBookmarks(token) {
    if (!token) return [];
    try {
        const url = `https://api.raindrop.io/rest/v1/raindrops/0?search=${encodeURIComponent('#tools')}&perpage=50&sort=-created`;
        const res = await fetch(url, { headers: { 'Authorization': `Bearer ${token}` } });
        if (!res.ok) return [];
        const data = await res.json();
        return data.items || [];
    } catch (e) {
        console.error('Failed to fetch #tools bookmarks:', e);
        return [];
    }
}

async function fetchAllLibraryBookmarks(token) {
    let all = [];
    let page = 0;
    while (page < 5) {
        const url = `https://api.raindrop.io/rest/v1/raindrops/0?perpage=50&page=${page}&sort=-created`;
        const res = await fetch(url, { headers: { 'Authorization': `Bearer ${token}` } });
        if (!res.ok) break;
        const data = await res.json();
        const items = data.items || [];
        all.push(...items);
        if (items.length < 50) break;
        page++;
    }
    return all;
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

function getCoverUrl(item) {
    if (item.cover && typeof item.cover === 'string' && item.cover.startsWith('http')) {
        return item.cover;
    }
    if (item.media && Array.isArray(item.media) && item.media.length > 0 && item.media[0]?.link) {
        return item.media[0].link;
    }
    return '';
}

function getFaviconUrl(domain) {
    const clean = getCleanDomain(domain);
    if (clean) {
        return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(clean)}&sz=64`;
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

function renderFallbackBanner(wrap, domain, link) {
    wrap.classList.add('placeholder');
    wrap.style.background = getDomainGradient(domain);
    const clean = getCleanDomain(domain, link);
    const logoUrl = getHighResLogoUrl(clean);

    wrap.innerHTML = '';
    const content = document.createElement('div');
    content.className = 'fallback-banner-content';

    const logo = document.createElement('img');
    logo.className = 'bookmark-placeholder-icon';
    logo.src = logoUrl;
    logo.alt = '';
    logo.addEventListener('error', () => {
        logo.style.display = 'none';
    });

    const name = document.createElement('span');
    name.className = 'fallback-domain-name';
    name.textContent = clean || 'Link';

    content.appendChild(logo);
    content.appendChild(name);
    wrap.appendChild(content);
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
    card.target = '_self';
    card.title = item.title || item.link;

    const coverUrl = getCoverUrl(item);
    const cleanDomain = getCleanDomain(item.domain, item.link);
    const faviconUrl = getFaviconUrl(cleanDomain);

    // 1. Cover Banner (with bulletproof CSP-compliant error handler)
    const coverWrap = document.createElement('div');
    coverWrap.className = 'bookmark-cover-wrap';

    if (coverUrl) {
        const img = document.createElement('img');
        img.className = 'bookmark-cover-img';
        img.alt = '';
        img.loading = 'lazy';

        img.addEventListener('error', () => {
            renderFallbackBanner(coverWrap, item.domain, item.link);
        });

        img.src = coverUrl;
        coverWrap.appendChild(img);
    } else {
        renderFallbackBanner(coverWrap, item.domain, item.link);
    }

    card.appendChild(coverWrap);

    // 2. Card Body
    const body = document.createElement('div');
    body.className = 'bookmark-body';

    const headerRow = document.createElement('div');
    headerRow.className = 'bookmark-header-row';

    const favImg = document.createElement('img');
    favImg.className = 'bookmark-favicon';
    favImg.src = faviconUrl;
    favImg.alt = '';
    favImg.addEventListener('error', () => {
        favImg.style.display = 'none';
        if (!headerRow.querySelector('.bookmark-favicon-fallback')) {
            const mini = document.createElement('div');
            mini.className = 'bookmark-favicon-fallback';
            mini.innerHTML = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="2" y1="12" x2="22" y2="12"></line><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path></svg>';
            headerRow.insertBefore(mini, domainSpan);
        }
    });

    const domainSpan = document.createElement('span');
    domainSpan.className = 'bookmark-domain';
    domainSpan.textContent = cleanDomain;

    headerRow.appendChild(favImg);
    headerRow.appendChild(domainSpan);

    const titleDiv = document.createElement('div');
    titleDiv.className = 'bookmark-title';
    titleDiv.textContent = item.title || cleanDomain || 'Untitled';

    body.appendChild(headerRow);
    body.appendChild(titleDiv);
    card.appendChild(body);

    return card;
}

// 6. Views Rendering (Optimized with DocumentFragments)
function renderHomepageView() {
    clearKeyboardSelection();
    toggleViewBtn.style.display = 'flex';
    toggleViewText.textContent = 'Show all';
    sectionTitleEl.textContent = 'Homepage';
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

function renderGroupedCollectionsView() {
    clearKeyboardSelection();
    toggleViewBtn.style.display = 'flex';
    toggleViewText.textContent = 'Show homepage';
    sectionTitleEl.textContent = 'All Collections';
    bookmarkContainer.innerHTML = '';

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
        const highResIcon = getHighResLogoUrl(cleanDomain);
        const ddgIcon = cleanDomain ? `https://icons.duckduckgo.com/ip2/${encodeURIComponent(cleanDomain)}.ico` : '';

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
        const isLocal = cleanDomain.includes('localhost') || cleanDomain.includes('127.0.0.1') || cleanDomain.startsWith('192.168.') || cleanDomain.startsWith('10.');
        if (cleanDomain && !isLocal) {
            const img = document.createElement('img');
            img.className = 'dock-icon';
            img.alt = title;
            img.loading = 'lazy';
            let triedDdg = false;

            const handleFallback = () => {
                img.remove();
                if (!dockLink.querySelector('.dock-proper-icon')) {
                    const properIcon = createFallbackToolIcon(item);
                    dockLink.insertBefore(properIcon, tooltip);
                }
            };

            img.addEventListener('error', () => {
                if (!triedDdg && ddgIcon) {
                    triedDdg = true;
                    img.src = ddgIcon;
                } else {
                    handleFallback();
                }
            });

            img.addEventListener('load', () => {
                if (img.naturalWidth <= 1 || img.naturalHeight <= 1) {
                    handleFallback();
                }
            });

            img.src = highResIcon;
            dockLink.appendChild(img);
        } else {
            const properIcon = createFallbackToolIcon(item);
            dockLink.appendChild(properIcon);
        }

        fragment.appendChild(dockLink);
    }

    dockItems.appendChild(fragment);
}

function showSetupState() {
    toggleViewBtn.style.display = 'none';
    if (toolsDock) toolsDock.style.display = 'none';
    bookmarkContainer.innerHTML = `
        <div class="empty-state">
            <h3>Connect Raindrop.io</h3>
            <p>Connect your Raindrop account to display your bookmarks directly on your new tab page.</p>
            <button id="setupPromptBtn" class="btn-primary">Connect Raindrop Token</button>
        </div>
    `;
    document.getElementById('setupPromptBtn')?.addEventListener('click', openModal);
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

    sectionTitleEl.textContent = `Search Results (${matches.length}): "${rawQuery.trim()}"`;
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
function renderTagChips(tagsList) {
    tagChipsContainer.innerHTML = '';
    if (!tagsList || tagsList.length === 0) {
        tagChipsContainer.innerHTML = '<div style="font-size: 0.8rem; opacity: 0.6; padding: 4px;">No tags found. Add one below!</div>';
        return;
    }

    const fragment = document.createDocumentFragment();
    tagsList.forEach(tagObj => {
        const chip = document.createElement('div');
        const lowerName = tagObj.name.toLowerCase();
        const isSelected = pendingHomepageTags.has(lowerName);

        chip.className = `tag-chip ${isSelected ? 'active' : ''}`;
        chip.innerHTML = `#${escapeHtml(tagObj.name)} ${tagObj.count > 0 ? `<span class="tag-chip-count">${tagObj.count}</span>` : ''}`;

        chip.addEventListener('click', () => {
            if (pendingHomepageTags.has(lowerName)) {
                pendingHomepageTags.delete(lowerName);
                chip.classList.remove('active');
            } else {
                pendingHomepageTags.add(lowerName);
                chip.classList.add('active');
            }
        });

        fragment.appendChild(chip);
    });

    tagChipsContainer.appendChild(fragment);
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

    // If chip already exists in DOM, just activate it
    const existingChips = Array.from(tagChipsContainer.querySelectorAll('.tag-chip'));
    const existing = existingChips.find(c => c.textContent.trim().toLowerCase().startsWith('#' + lower));

    if (existing) {
        existing.classList.add('active');
        existing.scrollIntoView({ block: 'nearest' });
    } else {
        const chip = document.createElement('div');
        chip.className = 'tag-chip active';
        chip.textContent = `#${raw}`;
        chip.addEventListener('click', () => {
            if (pendingHomepageTags.has(lower)) {
                pendingHomepageTags.delete(lower);
                chip.classList.remove('active');
            } else {
                pendingHomepageTags.add(lower);
                chip.classList.add('active');
            }
        });
        tagChipsContainer.prepend(chip);
        chip.scrollIntoView({ block: 'nearest' });
    }

    customTagInput.value = '';
}

addCustomTagBtn?.addEventListener('click', handleAddCustomTag);
customTagInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
        e.preventDefault();
        handleAddCustomTag();
    }
});

// 11. Modal & Settings (Optimized to avoid unnecessary refetches)
async function openModal() {
    const data = await getStoredData([
        STORAGE_KEYS.TOKEN,
        STORAGE_KEYS.GLASS_THEME,
        STORAGE_KEYS.TIME_FORMAT,
        STORAGE_KEYS.DOCK_POSITION,
        STORAGE_KEYS.HOMEPAGE_TAGS
    ]);

    const token = data[STORAGE_KEYS.TOKEN] || '';
    tokenInput.value = token;
    glassToneSelect.value = data[STORAGE_KEYS.GLASS_THEME] || 'dark';
    timeFormatSelect.value = data[STORAGE_KEYS.TIME_FORMAT] || '24';
    dockPositionSelect.value = data[STORAGE_KEYS.DOCK_POSITION] || 'bottom';
    disconnectBtn.style.display = token ? 'block' : 'none';

    // Initialize tags
    if (Array.isArray(data[STORAGE_KEYS.HOMEPAGE_TAGS]) && data[STORAGE_KEYS.HOMEPAGE_TAGS].length > 0) {
        homepageTags = data[STORAGE_KEYS.HOMEPAGE_TAGS];
    } else {
        homepageTags = ['homepage'];
    }
    pendingHomepageTags = new Set(homepageTags.map(t => t.toLowerCase()));

    populateTagSelector(token);

    modalBackdrop.classList.add('active');
    tokenInput.focus();
}

function closeModal() {
    modalBackdrop.classList.remove('active');
}

settingsFab.addEventListener('click', openModal);
modalCloseBtn.addEventListener('click', closeModal);
modalBackdrop.addEventListener('click', (e) => {
    if (e.target === modalBackdrop) closeModal();
});

modalSaveBtn.addEventListener('click', async () => {
    const token = tokenInput.value.trim();
    const selectedTone = glassToneSelect.value;
    const selectedFormat = timeFormatSelect.value;
    const selectedDockPos = dockPositionSelect.value;

    setGlassTone(selectedTone);
    setTimeFormat(selectedFormat);
    setDockPosition(selectedDockPos);

    // Save selected homepage tags
    const newTags = Array.from(pendingHomepageTags).filter(Boolean);
    const finalTags = newTags.length > 0 ? newTags : ['homepage'];
    const tagsChanged = JSON.stringify(finalTags) !== JSON.stringify(homepageTags);

    homepageTags = finalTags;
    await setStoredData({ [STORAGE_KEYS.HOMEPAGE_TAGS]: homepageTags });

    const stored = await getStoredData([STORAGE_KEYS.TOKEN]);
    const oldToken = stored[STORAGE_KEYS.TOKEN] || '';

    // If token changed, refetch everything
    if (token && token !== oldToken) {
        modalSaveBtn.disabled = true;
        modalSaveBtn.textContent = 'Saving...';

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
            viewMode = 'homepage';
            updateActiveView();
        } catch (err) {
            alert(`Failed to connect or fetch: ${err.message}`);
        } finally {
            modalSaveBtn.disabled = false;
            modalSaveBtn.textContent = 'Save Preferences';
        }
    } else if (tagsChanged) {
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
    }

    closeModal();
});

disconnectBtn.addEventListener('click', async () => {
    if (confirm('Disconnect Raindrop.io from BroHome?')) {
        await chrome.storage.local.remove([
            STORAGE_KEYS.TOKEN,
            STORAGE_KEYS.HOMEPAGE_CACHE,
            STORAGE_KEYS.ALL_CACHE,
            STORAGE_KEYS.TOOLS_CACHE,
            STORAGE_KEYS.COLLECTIONS_CACHE,
            STORAGE_KEYS.CACHE_TIME,
            STORAGE_KEYS.HOMEPAGE_TAGS
        ]);
        homepageBookmarks = [];
        allBookmarks = [];
        toolsBookmarks = [];
        collections = [];
        searchPool = [];
        homepageTags = ['homepage'];
        renderToolsDock([]);
        closeModal();
        showSetupState();
    }
});

// Refresh / Sync button
refreshBtn.addEventListener('click', async () => {
    const stored = await getStoredData([STORAGE_KEYS.TOKEN]);
    const token = stored[STORAGE_KEYS.TOKEN];
    if (!token) {
        openModal();
        return;
    }

    refreshBtn.style.opacity = '0.5';
    refreshBtn.style.pointerEvents = 'none';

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
        alert(`Refresh failed: ${err.message}`);
    } finally {
        refreshBtn.style.opacity = '1';
        refreshBtn.style.pointerEvents = 'auto';
    }
});

// 12. Background Switcher
function setBackground(index) {
    currentBgIndex = (index + BACKGROUNDS.length) % BACKGROUNDS.length;
    document.body.style.backgroundImage = `url('${BACKGROUNDS[currentBgIndex]}')`;
    chrome.storage.local.set({ [STORAGE_KEYS.BG_INDEX]: currentBgIndex });
}

prevBgBtn?.addEventListener('click', () => {
    setBackground(currentBgIndex - 1);
});

nextBgBtn?.addEventListener('click', () => {
    setBackground(currentBgIndex + 1);
});

// 13. Initialize
async function init() {
    const stored = await getStoredData([
        STORAGE_KEYS.TOKEN,
        STORAGE_KEYS.HOMEPAGE_CACHE,
        STORAGE_KEYS.ALL_CACHE,
        STORAGE_KEYS.TOOLS_CACHE,
        STORAGE_KEYS.COLLECTIONS_CACHE,
        STORAGE_KEYS.BG_INDEX,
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

    // Restore saved background
    if (typeof stored[STORAGE_KEYS.BG_INDEX] === 'number') {
        setBackground(stored[STORAGE_KEYS.BG_INDEX]);
    }

    // Preload wallpapers in idle/background for zero-flicker cycling
    preloadWallpapers();

    const token = stored[STORAGE_KEYS.TOKEN];
    if (!token) {
        showSetupState();
        return;
    }

    // 1. Instant Cache Render
    if (stored[STORAGE_KEYS.HOMEPAGE_CACHE]) {
        homepageBookmarks = stored[STORAGE_KEYS.HOMEPAGE_CACHE];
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
            document.getElementById('retryBtn')?.addEventListener('click', openModal);
        }
    }
}

init();
