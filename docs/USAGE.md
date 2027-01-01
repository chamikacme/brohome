# Using BroHome

[Project website](https://chamikacme.github.io/brohome/) · [Installation](../README.md#getting-started) · [Google setup](GOOGLE-SETUP.md)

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

## Wallpapers

Open **Settings → Appearance → Wallpaper source**, choose a source, and click **Save**.

- **System** cycles through BroHome’s built-in images using the homepage arrows.
- **Custom** uses an image from your device. The image is saved in your browser profile and is available when you switch back to Custom.
- **Wikimedia daily** displays the saved picture immediately when available. Open the homepage info icon for the creator, license, and source link.

With Wikimedia selected, the first new tab of each local calendar day starts at most one automatic refresh per browser profile. Other tabs use the local Cache Storage copy. The cached image has no expiration timer. BroHome replaces it only after a new image downloads and decodes successfully, and keeps the last good image when a refresh fails. Until the first successful download it uses the local background. **Retry wallpaper download** can retry a failed download from Settings before the next day.
