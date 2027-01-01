const commonsAttemptKey = 'commons_wallpaper_attempt_date';
let commonsRefresh;

async function fetchCommons(url) {
    const response = await fetch(url, {
        credentials: 'omit',
        headers: { 'Api-User-Agent': 'BroHome/1.0 (https://github.com/chamikacme/brohome)' },
        signal: AbortSignal.timeout(20000)
    });
    if (!response.ok) throw new Error(`Wikimedia returned HTTP ${response.status}`);
    return response;
}

async function refreshCommonsWallpaper(retry = false) {
    const now = new Date();
    const localDay = now.toLocaleDateString('sv-SE');
    const settings = await chrome.storage.local.get([commonsWallpaper.enabledKey, commonsAttemptKey]);
    if (!settings[commonsWallpaper.enabledKey] || (!retry && settings[commonsAttemptKey] === localDay)) return;

    // Record the attempt before networking so failures and worker restarts do not cause retries on every tab.
    await chrome.storage.local.set({ [commonsAttemptKey]: localDay });
    const utcDay = now.toISOString().slice(0, 10);
    const template = await fetchCommons(`https://commons.wikimedia.org/w/index.php?title=Template:Potd/${utcDay}&action=raw`);
    const filename = (await template.text()).match(/\{\{\s*Potd filename\s*\|\s*(?:1\s*=\s*)?([^|<}]+)/i)?.[1].trim();
    if (!filename) throw new Error('No Wikimedia picture was published for today.');

    const query = new URLSearchParams({
        action: 'query',
        format: 'json',
        formatversion: '2',
        titles: `File:${filename}`,
        prop: 'imageinfo',
        iiprop: 'url|extmetadata',
        iiurlwidth: '1920',
        iiextmetadatafilter: 'Artist|LicenseShortName'
    });
    const response = await fetchCommons(`https://commons.wikimedia.org/w/api.php?${query}`);
    const info = (await response.json()).query?.pages?.[0]?.imageinfo?.[0];
    if (!info?.thumburl || !info.descriptionurl || !info.extmetadata?.LicenseShortName?.value) {
        throw new Error('Wikimedia did not provide an image and its license.');
    }
    const imageUrl = new URL(info.thumburl);
    const sourceUrl = new URL(info.descriptionurl);
    const imageOrigins = ['https://upload.wikimedia.org', 'https://thumb.wikimedia.org'];
    if (!imageOrigins.includes(imageUrl.origin) || sourceUrl.origin !== 'https://commons.wikimedia.org') {
        throw new Error('Unexpected Wikimedia image or credit URL.');
    }

    const cache = await caches.open(commonsWallpaper.cacheName);
    const previous = await cache.match(commonsWallpaper.cacheUrl);
    if (previous?.headers.get('X-BroHome-Image') === imageUrl.href) return;

    const image = await (await fetchCommons(imageUrl)).blob();
    if (!/^image\/(jpeg|png|webp|gif|avif)$/.test(image.type) || image.size > 12 * 1024 * 1024) {
        throw new Error('Unsupported Wikimedia wallpaper.');
    }
    const bitmap = await createImageBitmap(image);
    bitmap.close();
    // Store image and attribution together, replacing the old entry only after successful decoding.
    await cache.put(commonsWallpaper.cacheUrl, new Response(image, {
        headers: {
            'Content-Type': image.type,
            'X-BroHome-Image': imageUrl.href,
            'X-BroHome-Source': sourceUrl.href,
            'X-BroHome-Artist': encodeURIComponent(info.extmetadata.Artist?.value || ''),
            'X-BroHome-License': encodeURIComponent(info.extmetadata.LicenseShortName.value)
        }
    }));
    await chrome.storage.local.set({ [commonsWallpaper.updatedKey]: Date.now() });
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (message?.type !== 'brohome-refresh-commons-wallpaper') return;
    commonsRefresh ??= refreshCommonsWallpaper(message.retry === true)
        .catch(error => ({ error: error.message }))
        .finally(() => { commonsRefresh = undefined; });
    commonsRefresh.then(result => reply(result ?? { ok: true }));
    return true;
});
