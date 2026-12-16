# BB Ultra Discussion Text Collector

A small browser script that gathers every post and reply in a Blackboard Ultra discussion into one panel, so instructors can copy them into Word in one click. Student names can be left out or included.

> **Removing names is not full anonymization.** The script replaces the names it recognizes, but nicknames, misspellings and personal details can remain. Always read the text before you share it.

**New to this?** Follow the [step-by-step install guide](INSTALL.md) for Chrome, Edge, Firefox and Safari.

---

## What it does

- Collects posts, replies, and replies to replies, of any length. No scrolling or opening threads first.
- Numbers everything by thread: `Post 3`, `Reply 3.1`, `Reply 3.1.1`.
- Marks posts by teaching staff with `(instructor)`.
- Offers two versions with matching numbers:

| | Without names (default) | With names |
|---|---|---|
| Author | Not shown | Last name, first name (username) |
| Classmates' names, emails and phone numbers in the text | Replaced with `[name]`, `[email]`, `[phone]` where found | Left as written |
| Intended use | Reading for themes | Matching responses to grades |

Pictures, videos and attachments are not copied.

## Quick start

1. Install [Tampermonkey](https://www.tampermonkey.net/). In Chrome or Edge, also turn on **Allow User Scripts** in the extension's settings.
2. Open [`bb-ultra-text-collector.user.js`](bb-ultra-text-collector.user.js) and click **Copy raw file**.
3. In Tampermonkey, choose **Create a new script**, replace the sample code with what you copied, and save.
4. Open a Blackboard Ultra discussion and click the green **Collect text** button in the bottom left corner.

## Using it at another school

The script runs on `courses.cscc.edu` and on addresses ending in `blackboard.com`. If your Blackboard has a different address, add a line near the top of the script next to the other `@match` lines:

```js
// @match        https://your-blackboard-address.edu/*
```

It needs Blackboard **Ultra** discussions. It was not built for Original course view.

## Privacy

- **It only reads.** It requests the discussion and class list from your own Blackboard site, using the login you already have. It never edits, posts or deletes.
- **Nothing goes to a third party.** There are no outside servers, analytics or external code.
- **Nothing is stored.** The text exists only in the open page until you copy it.

You can check this yourself: open your browser's developer tools, choose the **Network** tab, and click **Collect text**.

Compliance with FERPA also depends on how you store and share what you copy. Follow your institution's data policies, and ask your IRB before using student posts in research. Post numbers match across the two versions, so anyone who has both can identify the authors.

## How it works

1. The script requests posts and replies from Blackboard's REST API (`/learn/api/public/v1/`).
2. If that is not available, it opens collapsed replies and reads the page instead. The panel shows a yellow notice, posts may be missing, and the version with names is turned off.

## Known limits

- Always compare the post and reply totals with the ones Blackboard shows.
- Name removal relies on the class list. Students who have left the course may not be recognized.
- First names that are also ordinary words (Will, Grace, Chase) are replaced only in clear cases, such as after a greeting.
- Anonymous posts are meant to show as "Posted anonymously". Confirm this on your own site before relying on it.
- A Blackboard update could break the script. The **Diagnose** button creates a report with no names or student writing.

## Contributing

Issues and pull requests are welcome. Include the Diagnose report if something fails. **Never post real student names, writing or screenshots of real discussions.**

## License

MIT. See [LICENSE](LICENSE).

Built with assistance from Claude. This is an independent project, not affiliated with or endorsed by Blackboard, Anthology or Tampermonkey.
