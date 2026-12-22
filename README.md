# Claude Chat Saver

Local Manifest V3 Chrome extension that saves Claude chats (incognito chats by default) as Markdown files in `Downloads/Claude chats/`.

## Load locally in Chrome

1. Open `chrome://extensions` in Chrome (or Chromium).
2. Enable **Developer mode** (top right).
3. Click **Load unpacked**.
4. Select this folder: `/home/nikshaan/claude_local_incognito_chat_exporter`.
5. *(Optional)* If you use a Chrome Incognito window, click **Details** on **Claude Chat Saver** and enable **Allow in Incognito**.
   - Note: Claude's built-in *incognito chat* mode works inside regular Chrome windows too.
6. Open a chat on https://claude.ai/ (reload any already-open tab if needed) and click the extension icon to view status or click **Save now**.

## Where files go

- Saved files are written to `Downloads/Claude chats/<YYYY-MM-DD HH-MM> <title>.md`.
- The extension uses quiet downloads (`downloads.ui`) and removes the download-list entry after completion while keeping the file on disk.

## Settings (via toolbar popup)

- **Save automatically** (default: on): Saves after streaming stops (4s idle) or every 30s during long responses, and when closing/leaving a chat.
- **Only incognito chats (auto-save)** (default: on): Restricts auto-save to Claude incognito chats. Manual **Save now** works on any Claude chat.
- **Include Claude's thinking (when available)** (default: off): Includes thinking blocks when using Claude's conversation API data.

## Troubleshooting

- Reload the extension from `chrome://extensions` after making edits; existing `claude.ai` tabs should pick up the new script when reopened or reloaded.
- Check extension errors on `chrome://extensions` (click **service worker** to inspect `background.js` logs) or DevTools on `claude.ai` for `content.js`.
