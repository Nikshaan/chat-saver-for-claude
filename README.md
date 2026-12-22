# Claude Chat Saver

Local Manifest V3 Chrome extension that auto-saves Claude chats (incognito chats by default) to your computer, one file per chat, and exports to Markdown, PDF, Word, HTML, Text and JSON.

## Load locally in Chrome

1. Open `chrome://extensions` in Chrome (or Chromium).
2. Enable **Developer mode** (top right).
3. Click **Load unpacked**.
4. Select this folder: `/home/nikshaan/claude_local_incognito_chat_exporter`.
5. *(Optional)* If you use a Chrome Incognito window, click **Details** on **Claude Chat Saver** and enable **Allow in Incognito**.
   - Note: Claude's built-in *incognito chat* mode works inside regular Chrome windows too.
6. Open a chat on https://claude.ai/ (open tabs reconnect by themselves; refreshing an incognito chat deletes it) and click the extension icon to view status or press **Save**, or **Export** to choose a format (**Markdown**, **PDF**, **Word**, **HTML**, **Text**, **JSON**). **PDF** opens a print view.

## Where files go

- By default, saved files are written to `Downloads/Claude chats/<YYYY-MM-DD HH-MM> <title>.<ext>` (configurable folder and name template in Settings).
- You can also choose your own folder in Settings; if it isn't writable, files fall back to Downloads and the extension tells you.
- The extension hides the download button during saves until you download something yourself, and removes old download-list entries when replacing a file while keeping the file on disk.

## Settings (via Options page)

- **Save chats automatically** (default: on): Saves after each reply (4 s idle once streaming stops), or at a set interval (default 5 minutes), or only when you leave the chat. Closing a chat always triggers a save.
- **Which chats** (default: Incognito only): Restricts auto-save to Claude incognito chats or all chats. Manual export works on any Claude chat.
- **Save as** (default: Markdown): Format used for auto-save (`md`, `docx`, `html`, `txt`, `json`).
- **Skip chats shorter than** (default: 2 messages), **front matter**, **timestamps**, **thinking blocks**, **status dot**, **usage meter**, and **recovery copies** (kept locally in IndexedDB so you can search, bookmark, re-export and restore chats from **Library**).
- Shortcuts: `Ctrl+Shift+S` to save the current chat, `Alt+P` to open your prompts (changeable at `chrome://extensions/shortcuts`).

## Troubleshooting

- Reload the extension from `chrome://extensions` after making edits; open `claude.ai` tabs reconnect by themselves. Do **not** refresh an incognito chat — refreshing an incognito chat deletes it.
- Check extension errors on `chrome://extensions` (click **service worker** to inspect `background.js` logs) or DevTools on `claude.ai` for `content.js`.
