# <img src="icons/128.png" width="32" height="32" align="center" alt=""> Chat Saver for Claude

Saves your Claude chats to your computer automatically, including incognito chats, which disappear when you close them.

One file per chat, always up to date. No clicks, no account, no server.

<img src="docs/images/popup-export-dark.png" width="330" alt="The popup, showing the save status, six export formats and the auto-save switch">

## What it does

- **Saves by itself.** Each chat gets one file, updated after every reply.
- **Works with all chats.** It starts with incognito chats. One setting turns it on for every chat you open.
- **Exports** to Markdown, PDF, Word, HTML, text or JSON, one chat or many at once.
- **Keeps a library** you can search, with folders, tags, stars and bookmarks.
- **Stores your prompts.** Press `Alt+P` on Claude to pick one.
- **Continues a chat** in a new one, from the end or from any message.
- **Shows your Claude usage** next to the save status.

<img src="docs/images/library-dark.jpg" width="700" alt="The Library page, listing saved chats with search, filters and stars">

## Install

You need Chrome 116 or newer.

1. Download the ZIP from the [latest release](https://github.com/Nikshaan/chat-saver-for-claude/releases/latest) and unzip it.
2. Put the folder somewhere you'll keep it. If you move it later, your library starts empty.
3. Open `chrome://extensions` and turn on **Developer mode**.
4. Click **Load unpacked** and choose the folder.
5. Open [claude.ai](https://claude.ai) and start an incognito chat. After Claude replies, the file appears in `Downloads/Claude chats`.

To save every chat, open **Settings** and set **Which chats** to **All chats**.

## Good to know

- Saved chats are normal files, so anyone who uses your computer can open them.
- The extension doesn't send your chats anywhere. It only contacts claude.ai.
- Don't refresh an incognito chat. Refreshing deletes it.
- This is unofficial and not connected with Anthropic. It can break when Claude changes its site.
- Anthropic's terms restrict automated access. Check them before you use it, especially before exporting many chats.

## More

The [full guide](docs/GUIDE.md) covers every feature and setting, privacy, permissions, troubleshooting and updates.

The code was written with AI tools and tested on the real site.

Something not working? [Open an issue](https://github.com/Nikshaan/chat-saver-for-claude/issues)