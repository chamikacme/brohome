# BroHome

BroHome turns a Chromium new tab into a dashboard for bookmarks, Google Tasks, and Markdown notes. Customize the layout, keep frequently used links close, and use a built-in, custom, or daily Wikimedia Commons wallpaper.

[Project website](https://chamikacme.github.io/brohome/) · [Release notes](https://chamikacme.github.io/brohome/releases.html) · [Report an issue](https://github.com/chamikacme/brohome/issues/new)

**Current version · 1.0.0**

## Features

- **Bookmarks.** Save the current tab from the toolbar, organize bookmarks by collection and tag, and use selected tags for Quick Access. Press **/** on the dashboard to search the library.
- **Tools dock.** Drag your frequently used links into order. BroHome syncs that order alongside bookmarks in Google Drive.
- **Google Tasks.** View task lists and add, edit, complete, or delete tasks from the dashboard.
- **Markdown notes.** Browse, pin, search, and preview notes, then open them in the rich or Markdown editor. BroHome saves notes as Markdown files in Drive.
- **Wallpapers.** Choose a built-in or local image, or cache Wikimedia’s Picture of the Day. New tabs use the cached image and keep the last good copy if a refresh fails.

## Getting started

1. Clone the repository or [download the source ZIP](https://github.com/chamikacme/brohome/archive/refs/heads/main.zip) and extract it to a permanent folder.

   ```bash
   git clone https://github.com/chamikacme/brohome.git
   ```

2. Open `chrome://extensions` (Chrome), `edge://extensions` (Edge), or `brave://extensions` (Brave).
3. Turn on **Developer mode**, click **Load unpacked**, and select the folder that contains `manifest.json`.
4. Open a new tab. To enable Tasks, bookmarks, and notes, follow [Google setup](docs/GOOGLE-SETUP.md), then connect from **Settings → Connections**.

To update a clone, run `git pull --ff-only` in the checkout and click **Reload** on BroHome in each browser profile. For a ZIP installation, update the files in the same folder and reload the extension. Keep your local OAuth configuration when updating.

## Documentation

- [Usage guide](docs/USAGE.md) covers bookmark collections, Raindrop import, cross-profile sync, notes, and wallpapers.
- [Google setup](docs/GOOGLE-SETUP.md) covers creating a personal OAuth client and signing in from either browser.
- [Privacy policy](https://chamikacme.github.io/brohome/privacy.html) explains data storage, third-party requests, and disconnecting Google.
- [Contributing](CONTRIBUTING.md) covers local development and review.
- [Release checklist](RELEASING.md) covers versioning, release notes, packaging, and GitHub Pages.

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
| `docs/` | GitHub Pages homepage, privacy policy, and release notes, plus the locally bundled Google Sans fonts and license shared with the extension |

Load the repository root as an unpacked extension. Keep the optional, Git-ignored Google OAuth client file beside the manifest.

## License

BroHome’s own source is available under the [MIT License](LICENSE). The bundled
[Google Sans font](docs/fonts/OFL.txt) and [rich text editor dependencies](vendor/note-rich-editor.LICENSE.txt)
retain their respective licenses.
