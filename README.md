# BroHome

A fast, aesthetic new tab page powered by your **Raindrop.io** bookmarks with dynamic wallpapers, glassmorphism themes, and instant keyboard navigation.

---

## Features

- 🏠 **Curated Homepage**: Opens directly to bookmarks tagged with `#homepage`.
- 📁 **Grouped Collections**: Toggle "Show all" to see your full library grouped neatly by Raindrop collection.
- ⚡ **Zero-Latency Search**: 100% local, in-memory instant search across all your bookmarks with Google search fallback.
- 🖼️ **Full-Width Preview Banners**: Displays bookmark cover images with deterministic domain-gradient and high-res icon fallbacks (no broken images).
- ⌨️ **Keyboard Navigation**: Press `/` to search, use `↓` / `↑` to navigate cards, and `Enter` to open.
- 🎨 **Wallpaper sources**: Choose built-in wallpapers, a local image, or Wikimedia Commons Picture of the Day.
- 🌓 **Dark & Light Glass Tone**: Switch between Frosted Midnight and Frosted Day themes in settings.
- ⏰ **Clock & Date**: Live digital clock with configurable 24-hour and 12-hour (AM/PM) modes.

---

## Installation Guide

BroHome runs on any Chromium-based browser (**Helium**, **Google Chrome**, **Brave**, **Microsoft Edge**, **Arc**, etc.).

### Step 1: Clone or Download

Clone this repository to a permanent location on your computer:

```bash
git clone https://github.com/<your-username>/BroHome.git
```

> **Note:** Keep this folder in a place you won't accidentally delete or move (e.g. `Documents/Projects/BroHome`).

---

### Step 2: Load into Your Browser

1. Open your browser's extensions page:
   - **Helium / Chrome**: `chrome://extensions` (or `helium://extensions`)
   - **Brave**: `brave://extensions`
   - **Edge**: `edge://extensions`
   - **Arc**: `arc://extensions`
2. Turn on the **Developer mode** toggle (usually in the top-right corner).
3. Click the **Load unpacked** button.
4. Select the `BroHome` folder.
5. Open a new tab (`Ctrl + T` / `Cmd + T`).

---

### Step 3: Connect Raindrop.io

1. Open your [Raindrop.io Settings &rarr; Integrations](https://app.raindrop.io/settings/integrations).
2. Under **For Developers**, click **Create New App** (e.g. name it `BroHome`).
3. Click **Create Test Token** and copy the generated token.
4. On your BroHome new tab page, click the **Settings** gear icon in the bottom-right corner.
5. Paste your token and click **Save Preferences**.
6. Tag your favorite bookmarks in Raindrop with `homepage` to display them on your home screen!

---

## Updating in the Future

Whenever you update or push changes to GitHub, updating your browser is effortless:

```bash
cd path/to/BroHome
git pull
```

Then go to `chrome://extensions` and click the **Reload** (circular arrow) button on the BroHome card. All your settings and bookmarks stay preserved!


## Package Google Tasks for multiple users

Create a **Desktop app** OAuth client in Google Cloud and download its JSON.
Save it as `google-tasks-client.json` beside `manifest.json` in the unpacked
extension or in your distribution package. This file is ignored by Git
and should have Google's `installed` credential format.

Reload BroHome. Google Tasks uses the packaged client automatically and
shows the manual OAuth fields only when that file is missing or invalid.
Access and refresh tokens stay in the BroHome profile that completes the connection.

### Connect Google Tasks and Notes

Go to **Settings → Connections → Google Tasks & Notes → Connect**. Choose **Sign in with Google** to approve in the browser running BroHome. Keep the BroHome tab open while you complete approval in the Google tab. BroHome detects Google's return address, closes the approval tab, and connects Tasks and Notes.

After updating an existing installation, reload BroHome from `chrome://extensions` and open a fresh new tab. The updated manifest includes navigation and local callback permissions needed for automatic sign-in. If Chrome prompts for the updated permissions, allow them before trying **Sign in with Google** again.

Choose **Approve from another browser** to use an existing Google session elsewhere:

1. In the profile running BroHome, open **Settings → Connections → Google Tasks & Notes → Connect** and click **Approve from another browser**.
2. Open the copied approval link in a browser where your Google account is already signed in. Select that account and grant access to Google Tasks and Drive.
3. Copy the full address from the final page. With the default loopback address, the browser may show a connection error. The address bar still contains the result.
4. Paste that address into the original BroHome profile and click **Complete Connection**. Keep the final address private. The profile running BroHome only needs the address, so you can leave its Google session as it is.

Desktop OAuth clients are public clients. Anyone with the extension
package can read its client credentials. Use a Desktop app credential
dedicated to BroHome, and keep confidential Web application credentials
on a server. BroHome uses PKCE for the authorization code exchange.

## Wallpapers

Open **Settings → Appearance → Wallpaper source**, choose a source, and click **Save**.

- **System** cycles through BroHome’s built-in images using the homepage arrows.
- **Custom** uses an image from your device. The image is saved in your browser profile and is available when you switch back to Custom.
- **Wikimedia daily** displays the saved picture immediately when available. Open the homepage info icon for the creator, license, and source link.

With Wikimedia selected, the first new tab of each local calendar day starts at most one automatic refresh per browser profile. Other tabs use the local Cache Storage copy. The cached image has no expiration timer. BroHome replaces it only after a new image downloads and decodes successfully, and keeps the last good image when a refresh fails. Until the first successful download it uses the local background. **Retry wallpaper download** can retry a failed download from Settings before the next day.

## Project layout

- `src/dashboard/` contains the new-tab page, bookmark views, and dashboard preferences.
- `src/bookmarks/` contains the Raindrop API client.
- `src/tasks/` contains the Tasks widget and shared Google authorization. `google-sign-in.js` handles the dashboard side of same-browser approval, and `google-sign-in-worker.js` detects the callback in the extension background.
- `src/notes/` contains the Notes widget, Drive Notes service, editor page, Notes styles, and rich editor source.
- `src/deletions/` contains the Undo queue, dashboard notice, and shared background worker entry point.
- `src/wallpapers/` contains the Wikimedia refresh module and shared cache configuration.
- `src/shared/` contains the main stylesheet, row menu, and sync status UI.
- `assets/icons/` and `assets/wallpapers/` contain the extension icons and built-in backgrounds.
- `vendor/` contains the bundled rich editor and its license.

Load the repository root as an unpacked extension. The root `manifest.json` registers
`src/dashboard/index.html` as the new-tab page and
`src/deletions/deletion-worker.js` as the background worker. Keep the optional
`google-tasks-client.json` beside the manifest.
