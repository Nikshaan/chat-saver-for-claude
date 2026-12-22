# Chat Saver for Claude — Guide

Back to the [overview](../README.md).

## Contents

- [Install](#install)
- [Your first saved chat](#your-first-saved-chat)
- [Features](#features)
- [Settings](#settings)
- [Privacy](#privacy)
- [Permissions](#permissions)
- [Good to know](#good-to-know)
- [If something goes wrong](#if-something-goes-wrong)
- [Update and remove](#update-and-remove)
- [For developers](#for-developers)
- [Credits](#credits)

## Install

You need **Google Chrome 116 or newer**. Other browsers are untested.

1. Download the ZIP from the [latest release](https://github.com/Nikshaan/chat-saver-for-claude/releases/latest) (or via **Code** → **Download ZIP** on the [repository page](https://github.com/Nikshaan/chat-saver-for-claude)).
2. Unzip the downloaded file to a permanent spot on your computer, such as a folder inside **Documents**. Keep this folder in the same place — moving or renaming the extension folder makes Chrome treat it as a new extension, with an empty library and no prompts.
3. Open Chrome and type `chrome://extensions` into the address bar, then press Enter.
4. Turn on **Developer mode** in the top-right corner.
5. Click **Load unpacked** in the top-left corner.
6. Choose the unzipped folder that contains `manifest.json`.
7. Pin the icon so it is easy to reach: click the puzzle-piece icon next to Chrome's address bar, then click the pin icon beside **Chat Saver for Claude**.
8. Optional: Claude's own *incognito chat* works in a normal Chrome window. If you also want to use a **Chrome Incognito window**, click **Details** on **Chat Saver for Claude** in `chrome://extensions` and turn on **Allow in Incognito**.

## Your first saved chat

1. Open [claude.ai](https://claude.ai) and start an incognito chat (or any chat if you changed **Which chats** to **All chats** in Settings).
2. Send a message and wait for Claude's reply to finish.
3. Wait about 4 seconds. The status dot on the page turns green and a short notice appears the first time a chat is saved.
4. Open your **Downloads** folder, then open the **Claude chats** folder inside it. Your chat is saved there as a `.md` (Markdown — plain text with simple formatting) file named `<YYYY-MM-DD HH-MM> <title>.md`.

Chrome's download button stays hidden after a save so it does not distract you. It comes back the next time you download a file yourself. Old download-list entries are cleared when a file is updated, while the file on your computer stays intact.

## Features

### Saving

- Works with all Claude chats. By default, auto-save starts with **Incognito** chats only; open **Settings** and set **Which chats** to **All chats** to save every chat you open automatically.
- Choose when auto-save runs: **After a reply** (default, about 4 seconds after the reply finishes), **On a timer** (every 10 seconds or more), or **On leaving**. Closing a chat always triggers a final save.
- Keeps one file per chat and updates it in place, including after you close and reopen the tab.
- Saves long chats in full by reading the chat's active branch from Claude's own data, even when Claude only keeps a few rows visible on screen.
- Click **Pause** in the popup to pause auto-save for one chat, and **Resume** to turn it back on. Chats shorter than **Skip chats shorter than** (default 2 messages) are skipped.
- Checks whether the saved file is still on disk. If you delete it, the popup shows **File deleted** and pressing **Save** writes it back with the same name.
- Shows failed saves in the popup and dot, never reports them as saved, and retries automatically.
- Keeps a temporary copy of unsaved text while a chat is open, so if Chrome shuts down suddenly, almost all unsaved text is saved the next time Chrome starts.

### Exporting

- Open the popup and click **Export** to save the current chat as **Markdown** (`.md`), **PDF**, **Word** (`.docx`), **HTML**, **Text** (`.txt`), or **JSON**. **PDF** opens a print view where you can save as PDF or print.
- Click **Copy** in the popup to copy the current chat as Markdown.
- Select text on Claude's page, right-click it, and choose **Save selection** to save just that snippet as its own file.
- Export several chats at once from **Library**, including regular chats in your Claude account under **On Claude**.

### Popup

- Shows the current status (**Saved**, **Waiting to save**, **Not saved yet**, **Paused**, **File deleted**, **Couldn't save**, or **No messages yet**), message count, and approximate token count (shown once a chat passes about 200 tokens — tokens are small chunks of words that AI models count).
- **Open file** and **Show in folder** appear for files saved inside Downloads while the file still exists.
- Shows your **5-hour usage** and **7-day usage** meters when available. You can hide them in Settings.
- Shows a small count or warning badge on the Chrome toolbar icon (`!` for an error or deleted file, a dot while unsaved, or the saved message count).

<img src="images/popup-saved-dark.png" width="330" alt="Chat Saver for Claude popup in dark mode showing Saved 03:30 AM, 122 messages, about 257k tokens, the 122 toolbar badge, Open file and Show in folder links, folder access warning, Pause toggle, and 5-hour and 7-day usage meters">

### Library

- Open **Library** from the popup to browse **Saved here**, **On Claude**, and **Bookmarks**.
- Search inside titles and message text, filter by **All chats**, **Starred**, **Incognito**, folders, or tags, and star individual chats.
- Select one or more chats (or click **Select all**) to **Export**, assign a **Folder…**, set **Tags…**, or **Remove** them from the library. Removing a chat deletes it from the library, not from your disk.
- Click a chat title to open it in the built-in reader, where you can add or remove bookmarks on any message. Search in message text, the reader, and exporting again from **Saved here** require **Recovery copies** to stay on.

### Prompts

- Open **Prompts** from the navigation bar (or from the popup when not on Claude) to add, edit, delete, and search reusable prompts.
- Put `{{topic}}` (or any word inside double curly braces) in a prompt to create blanks you can fill in each time you insert it.

<img src="images/prompts-dark.png" width="700" alt="Prompts page in dark mode showing four reusable prompt templates with Edit and Delete buttons above the New prompt form">

- On Claude's page, open the prompt picker from the popup (**Prompts**) or press `Alt+P`. Use the arrow keys, `Enter`, and `Esc` to pick a prompt. You can also click **Save what I've typed** to turn your current message box text into a new prompt, or **Edit prompts** to manage the full list.

<img src="images/prompt-picker-dark.png" width="700" alt="Prompt picker overlay on Claude's dark page showing a search box, four prompt templates, Save what I've typed, and Edit prompts">

### On Claude's page

- A movable status dot sits on Claude's page. Click it to save right away, or drag it anywhere you like (you can reset it in Settings). A short notice appears the first time a chat is saved, or warns if a file went to Downloads instead of your chosen folder.

<img src="images/status-dot-dark.png" width="700" alt="Claude's dark chat page showing a green status dot and a confirmation notice that the chat was saved to Downloads/Claude chats">

- Right-click on Claude's page to **Save selection**, **Bookmark this message**, or **Continue from here in a new chat** (includes only up to that message).
- Click **Continue** in the popup to continue the whole chat in a new tab. Both **Continue** actions only fill the message box (or copy the text if the box is not found) and never send it for you.
- Default shortcuts: `Ctrl+Shift+S` to save the current chat and `Alt+P` to open your prompts. Click **Change shortcuts** in Settings to change them in Chrome.

### Settings

- Adjust saving rules, file format and folder, file naming, dates, Claude's thinking, the status dot, usage meters, shortcuts, and recovery copies.
- Automatically follows your computer's light or dark appearance.

<img src="images/settings-dark.png" width="700" alt="Settings page in dark mode showing Saving and Files controls with Auto-save enabled, Incognito selected, After a reply, Markdown, My own folder selected, and four collapsed detail sections">

| Setting | What it does | Default |
|---|---|---|
| **Auto-save** | Turns automatic saving on or off. | On |
| **Which chats** | Auto-save **Incognito** chats only, or **All chats**. | Incognito |
| **When** | Save **After a reply**, **On a timer**, or **On leaving**. | After a reply |
| **Save every** | Interval used for **On a timer** (minimum 10 seconds). | 5 minutes |
| **Format** | Auto-save format: Markdown, Word, HTML, Text, or JSON. (PDF is manual export only.) | Markdown |
| **Folder** | Save **In Downloads** or **My own** folder (any folder except Documents, Desktop, or Downloads themselves; a folder inside them is fine). | In Downloads |
| **Folder inside Downloads** | Subfolder name created inside Downloads. | `Claude chats` |
| **File name** | Pattern using `{date}`, `{time}`, and `{title}`. | `{date} {time} {title}` |
| **Title, date and tags at the top of Markdown files** | Adds a short header block (front matter) at the top of `.md` files. | On |
| **Message times, when available** | Includes message timestamps when Claude provides them. | Off |
| **Claude's thinking, when available** | Includes Claude's thinking blocks when present in Claude's data. | Off |
| **Skip chats shorter than** | Minimum message count before auto-save runs (1 to 50). | 2 |
| **Status dot on Claude's page** | Shows or hides the draggable dot (**Reset position** puts it back). | On |
| **Usage meters in the popup** | Shows or hides the 5-hour and 7-day usage bars. | On |
| **Keep a copy of saved chats inside the extension** | Keeps full local recovery copies for search, the reader, and re-exporting. | On |

## Privacy

- No external server, no analytics, and no tracking. The extension doesn't send your chats anywhere. They stay with Claude, as usual, and in the files on your computer.
- The extension only contacts `claude.ai` (using your own logged-in browser session to read chats and usage meters).
- Remember that saving an incognito chat turns it into a normal file on your computer that anyone with access to your account can open.
- Turning off **Keep a copy of saved chats inside the extension** deletes the full copies stored inside Chrome (IndexedDB), but the library still keeps each chat's title, dates, and the first letters of each message so it can recognise and update saved files. Removing a chat from the library deletes those too.

## Permissions

| Permission | Why it is needed |
|---|---|
| `downloads` | Saves chat files into your Downloads folder, checks whether they still exist, and lets **Show in folder** work. |
| `downloads.ui` | Temporarily hides Chrome's download button after a save until you download something yourself. |
| `downloads.open` | Needed only for **Open file** in the popup. |
| `storage` | Stores your settings, prompts, and temporary drafts/pending saves on your computer. |
| `unlimitedStorage` | Lets the extension store recovery copies of long chats without hitting Chrome's default limit. |
| `scripting` | Reconnects already-open `claude.ai` tabs when needed. |
| `contextMenus` | Adds the right-click options on `claude.ai`. |
| `offscreen` | Builds files and writes to your chosen folder outside the main background worker. |
| `https://claude.ai/*` | Lets the extension read chats on `claude.ai`, show the dot and prompt picker, and fetch Claude's chat and usage data. |

## Good to know

- This extension is unofficial and is not made by, endorsed by, or connected with Anthropic.
- It reads Claude's website and the data that site uses. If Claude changes its page or data format, saving may stop working until the extension is updated.
- Anthropic's terms restrict automated access. Check those terms before using this extension, especially before exporting many chats at once.
- In rare cases, a chat can end up with a second file — for example, after Chrome closes suddenly when a chat only has very short replies.
- If you replace a prompt or reply with a shorter version, the saved file can sometimes keep the old wording.

## If something goes wrong

- **No dot on Claude's page:** Check that the extension is enabled in `chrome://extensions`, that **Status dot on Claude's page** is on in Settings, and (in a Chrome Incognito window) that **Allow in Incognito** is turned on. Open Claude tabs reconnect on their own after an update.
- **Popup says "No messages yet":** Make sure you are on an open chat on `claude.ai` with at least one message. If Claude renamed its page elements, check for an updated version of the extension.
- **Popup says "File deleted":** The saved file was moved or deleted outside the extension. Click **Save** to restore it with the same name.
- **Chrome asks for folder access again:** Open **Settings**, click **Allow again**, and choose "Allow on every visit" if Chrome offers it. Until then, saves fall back to Downloads and tell you.
- **After updating the extension:** Open Claude tabs reconnect by themselves. **Do not refresh an incognito chat** — refreshing an incognito chat deletes it.

## Update and remove

- **Update:** Download the new ZIP and replace the files inside the **same extension folder**. Moving or renaming the folder makes Chrome treat it as a new extension, with an empty library and no prompts. Then click the reload icon on **Chat Saver for Claude** in `chrome://extensions`.
- **Remove:** Open `chrome://extensions` and click **Remove** on **Chat Saver for Claude**. Removing the extension deletes its library, bookmarks, prompts, and settings inside Chrome, but **leaves your saved files on disk**.

## For developers

Plain JavaScript, HTML, and CSS (Manifest V3) with no build step and no runtime dependencies.
- `content.js` / `prompts.js`: page reader, auto-save triggers, status dot, and prompt picker on `claude.ai`.
- `background.js` / `offscreen.js`: save queue, chat matching, downloads, and custom-folder writes.
- `shared.js` / `docx.js` / `db.js`: settings defaults, Markdown/HTML/Text/JSON/Word writers, and IndexedDB storage.
- `popup.*`, `options.*`, `library.*`, `view.*`, `print.*`, `ui.css`: popup, settings, library/prompts, reader, and print view.

## Credits

Uses the [Barlow](https://github.com/jpt/barlow) font (`fonts/barlow-400.woff2`, `fonts/barlow-600.woff2`), licensed under the SIL Open Font License 1.1 (`fonts/LICENSE.txt`).
