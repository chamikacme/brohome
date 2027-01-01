# BroHome

BroHome is a Chromium new-tab extension for bookmarks, Google Tasks, and Markdown notes. It uses Google Drive to sync bookmarks and notes, and keeps a local cache for quick access.

- **Quick Access** shows bookmarks with your selected tags. Switch to **Show all bookmarks** to browse every collection on the dashboard.
- **Bookmark manager** searches and groups the full library, with controls to edit, move, and delete bookmarks. Save the current tab from the toolbar popup.
- **Notes library** shows all notes and a pinned view. Search titles and previews, then open a note in the same-tab Markdown editor.
- **Tools dock** shows bookmarks tagged `tools`. Drag to change the shared order.
- **Dashboard** includes Google Tasks, light and dark themes, a 12- or 24-hour clock, and built-in, custom, or Wikimedia wallpapers.
- Press **/** to search bookmarks on the dashboard, use the arrow keys to select a result, and press **Enter** to open it.

## Installation Guide

Load BroHome as an unpacked extension in a Chromium browser with Developer mode.

### Step 1: Clone or Download

Clone this repository to a permanent location on your computer:

```bash
git clone https://github.com/chamikacme/brohome.git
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

### Step 3: Connect Google

Open **Settings → Connections** and connect Google. An existing Google Drive connection for Notes also works for bookmarks. See [Google sign-in setup](#connect-google-tasks-notes-and-bookmarks) to configure the OAuth client or approve from another browser.

## Bookmarks

- **Save the current tab.** Click BroHome in the toolbar or Extensions menu. Edit the prefilled title and URL, add a description, and choose an existing collection if available. Select previous tags or type new tags separated by commas. Click **Save bookmark**.
- **Manage the full library.** Open **Manage bookmarks** from the dashboard or toolbar popup. Use the collections sidebar or search by title, URL, tag, collection, or description. **Edit** updates a bookmark in place. **Delete** asks for confirmation and removes it from the library and dock.
- **Curate the dashboard.** Choose the tags for **Quick Access** in Settings. Use **Show all bookmarks** to switch to the grouped dashboard view. Bookmark search includes the full library.
- **Reorder the dock.** Drag tools in the dock to save immediately, or use **Settings → Dashboard → Dock item order** and save your preferences. An existing local order can seed Drive if no shared order has been saved yet.

### Optional one-time Raindrop import

In **Settings → Connections → Bookmark migration**, click **Import from Raindrop**. Use a previously saved token or create a test token under **For Developers** in [Raindrop Settings → Integrations](https://app.raindrop.io/settings/integrations). BroHome copies active bookmarks, tags, and collections, preserving any bookmarks already saved in BroHome. After the import succeeds, BroHome clears the legacy token and cache from the importing profile. Changes in Raindrop after the import do not sync.

### Sync across profiles

Bookmarks and dock order are stored in **BroHome Data/BroHome Bookmarks.json**. Connect the same Google account with the same OAuth client in each profile to use that library. Ordinary new tabs reuse the local bookmark cache for up to five minutes. Reload the dashboard or use **Sync bookmarks** to check Drive immediately for edits and dock order from other profiles.

## Notes

Open the **Notes library** from the dashboard’s Notes card or the bookmark manager. Use **All notes**, **Pinned**, or search, and click a title or **Edit** to open the note in the same tab. **New note** creates a Markdown note in the same editor. The **Notes library** link in the editor returns to the list.

BroHome saves Markdown files in **BroHome Data**. Older files from **BroHome Notes** are migrated without changing their file IDs. The dashboard and library list use cached Drive metadata, including short description previews. They refresh via the Drive list API, and only opening or previewing a particular note loads its body.

## Updating in the Future

Pull the latest changes from the repository:

```bash
cd path/to/BroHome
git pull
```

Then go to `chrome://extensions` and click the **Reload** (circular arrow) button on the BroHome card. Open a fresh tab after reloading. Chrome may prompt for new extension permissions.


## Package the Google OAuth client

Create a **Desktop app** OAuth client in Google Cloud and download its JSON.
Save it as `google-tasks-client.json` beside `manifest.json` in the unpacked
extension or in your distribution package. This file is ignored by Git
and should have Google's `installed` credential format.

Reload BroHome. The Google connection uses the packaged client automatically and
shows the manual OAuth fields only when that file is missing or invalid.
Access and refresh tokens stay in the BroHome profile that completes the connection.

### Connect Google Tasks, Notes, and Bookmarks

Go to **Settings → Connections → Google Tasks, Notes & Bookmarks → Connect**. Choose **Sign in with Google** to approve in the browser running BroHome. Keep the BroHome tab open while you complete approval in the Google tab. BroHome detects Google's return address, closes the approval tab, and connects Tasks, Notes, and Bookmarks.

After updating an existing installation, reload BroHome from `chrome://extensions` and open a fresh new tab. The updated manifest includes navigation and local callback permissions needed for automatic sign-in. If Chrome prompts for the updated permissions, allow them before trying **Sign in with Google** again.

Choose **Approve from another browser** to use an existing Google session elsewhere:

1. In the profile running BroHome, open **Settings → Connections → Google Tasks, Notes & Bookmarks → Connect** and click **Approve from another browser**.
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

| Path | Responsibility |
| --- | --- |
| `manifest.json` | Unpacked extension entry points and permissions |
| `src/background.js` | Loads the worker modules for bookmark saves, OAuth callbacks, deferred deletions, and wallpaper refresh |
| `src/dashboard/` | New-tab dashboard and settings |
| `src/bookmarks/` | Toolbar popup, bookmark manager, Drive library, and Raindrop migration |
| `src/notes/` | Dashboard widget, notes library, Drive metadata and body cache, and Markdown editor |
| `src/tasks/` | Google Tasks and shared Google OAuth flow |
| `src/deletions/` | Undo queue and worker for task and note deletions |
| `src/wallpapers/` | Wikimedia refresh and cache |
| `src/shared/` | Drive utilities, shared theme and library styles, and reusable controls |
| `assets/` | Extension icons and built-in backgrounds |
| `vendor/` | Bundled rich editor and license |
| `docs/` | GitHub Pages homepage and privacy policy, plus the locally bundled Google Sans fonts and license shared with the extension |

Load the repository root as an unpacked extension. Keep the optional, Git-ignored Google OAuth client file beside the manifest.
