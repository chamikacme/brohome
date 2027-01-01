# Contributing to BroHome

[Project website](https://chamikacme.github.io/brohome/) · [Issue tracker](https://github.com/chamikacme/brohome/issues)

## Report a problem

Include the BroHome version, browser and OS versions, steps to reproduce, and the expected and actual behavior. Share a console error or screenshot if it helps. Remove OAuth details, note and task contents, and private URLs before posting.

For a suspected vulnerability, follow the [security policy](SECURITY.md).

## Make a change

1. Fork or clone the project, create a branch, and [load the checkout unpacked](README.md#getting-started). Use a separate browser profile and a test Google account for changes that write to Google.
2. Follow the [project layout](README.md#project-layout). Keep new-tab code under `src/` and public site files under `docs/`. The website uses static HTML and CSS.
3. Reload BroHome from the extensions page after edits. Open a fresh tab and test the affected feature and its empty, error, and narrow-layout states. For website edits, run `python -m http.server 8000 --directory docs` from the repository root and open `http://localhost:8000/`.
4. Run `git diff --check` and use `node --check path/to/changed.js` for changed JavaScript files. Check that changed HTML links work.
5. Open a pull request with a short summary and what you tested. Add screenshots for visible UI changes and update the relevant documentation when behavior changes.

Keep credentials and personal test data out of commits. Maintainers handle version bumps and publishing using the [release checklist](RELEASING.md).
