# Google setup

[Project website](https://chamikacme.github.io/brohome/) · [Installation](../README.md#getting-started) · [Privacy policy](https://chamikacme.github.io/brohome/privacy.html)

Google is optional for the basic new-tab experience. It is required for Google Tasks and the Drive-backed bookmark and notes libraries.

1. Create or select your own [Google Cloud project](https://console.cloud.google.com/).
2. In **APIs & Services → Library**, enable the **Google Tasks API** and **Google Drive API**.
3. Configure **Google Auth Platform**. Set up branding and audience. If using an external app in Testing, add the Google account you want to connect under **Test users**.
4. Under **Clients**, create a **Desktop app** OAuth client and download its JSON.

## Package the Google OAuth client

Save it as `google-tasks-client.json` beside `manifest.json` in the unpacked
extension or in your distribution package. This file is ignored by Git
and should have Google's `installed` credential format.

Reload BroHome from your browser's extensions page. The Google connection uses the packaged client automatically and
shows the manual OAuth fields only when that file is missing or invalid.
Access and refresh tokens stay in the BroHome profile that completes the connection.

## Connect Google Tasks, Notes, and Bookmarks

Go to **Settings → Connections → Google Tasks, Notes & Bookmarks → Connect**. Choose **Sign in with Google** to approve in the browser running BroHome. Keep the BroHome tab open while you complete approval in the Google tab. BroHome detects Google's return address, closes the approval tab, and connects Tasks, Notes, and Bookmarks.

Choose **Approve from another browser** to use an existing Google session elsewhere:

1. In the profile running BroHome, open **Settings → Connections → Google Tasks, Notes & Bookmarks → Connect** and click **Approve from another browser**.
2. Open the copied approval link in a browser where your Google account is already signed in. Select that account and grant access to Google Tasks and Drive.
3. Copy the full address from the final page. With the default loopback address, the browser may show a connection error. The address bar still contains the result.
4. Paste that address into the original BroHome profile and click **Complete Connection**. Keep the final address private. The profile running BroHome only needs the address, so you can leave its Google session as it is.

Desktop OAuth clients are public clients. Anyone with the extension
package can read its client credentials. Use a Desktop app credential
dedicated to BroHome, and keep confidential Web application credentials
on a server. BroHome uses PKCE for the authorization code exchange.

## Troubleshooting

- If **Connect** displays manual client fields, verify the JSON uses the Desktop app credential format and sits next to the manifest. Reload BroHome after editing the file.
- If Google blocks approval while the Cloud app is in Testing, confirm the account you selected is listed as a test user.
- To share bookmarks, notes, and dock order across profiles, use the same Google account and OAuth client in each profile.
- Never include access tokens, refresh tokens, the OAuth JSON, or the final approval URL in an issue or screenshot.
