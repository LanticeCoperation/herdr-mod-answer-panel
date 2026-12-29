# Answer panel

A Herdr pane that shows the pages made by the [Answer me with HTML](https://github.com/QingYunA/answer-me-with-html) Claude Code skill, instead of opening them in the browser. When the skill writes a page, the pane opens to the right of the terminal you are in, shows the page as the browser would draw it (diagrams, tables, callouts), and gives the keyboard straight back to the terminal. A second page reuses the same pane; a page that the skill patches in place refreshes in it.

![Answer panel](preview.png)

## What you see

The pane has two parts, top to bottom. All colors come from `theme()`, so it follows the person's theme.

- **Header, 36px**, background `chrome`, 1px `border` line under it, 10px side padding, 6px gaps.
  - On the left, the page's `<title>` in 13px weight-600 `foreground`, truncated. Before any page arrives it reads `HTML 回答`.
  - `轉圖中…` in 11px `dim` while the page is being turned into pictures.
  - Seven buttons, each 24px high, 8px side padding, radius 4, 12px text, 1px `border` outline (`accent` outline, `accent` text and `selected` fill when active; `dim` text when disabled; `hover` fill on hover):
    - `◀` older page and `▶` newer page, through the pages in the skill's folder, newest first.
    - `圖` picture mode and `文` text mode; the active one is lit.
    - `100%`: picture mode at the page's real size (1200 CSS px wide), scrolling both ways with always-visible scrollbars; lit when on, disabled in text mode.
    - `⤢` zooms the pane to the whole tab (`⤡` and lit while zoomed).
    - `瀏覽器` opens the page in the system browser.
- **Body**, background `background`, scrolls vertically (both ways when `100%` is on).
  - **Picture mode (default):** the page's PNG slices stacked edge to edge, each fitted to the pane's width (`100%`: at least half the PNG's pixel width).
  - **Text mode:** 16px padding; the page's Markdown source drawn natively by `TextView.markdown` at 14px, selectable.
  - Before any page: `等待 answer-me-with-html 產生頁面。新頁面會自動顯示在這裡。` in 13px `muted`.
  - In picture mode while the PNGs are made, the text version shows under `正在轉成圖片，先顯示文字…` (12px `dim`). If they can't be made, `轉圖失敗，改顯示文字：<reason>` in 12px `blocked` above the text.

## How it behaves

- **New page** (`am render`): within about a second (at most 5 s) the page shows in a pane to the right of the focused pane of the shown tab. If that tab already has the pane, the page replaces what it shows and no pane is added. Focus goes back to the pane that had it.
- **Patched page** (`am patch`, written over the same file): the pane reloads it.
- **Ctrl-click** (Cmd-click on macOS) on a page path or `file://` link in a terminal opens it in the pane beside that terminal, not the browser.
- `◀ ▶` step through the folder's pages; the pane follows. `圖` / `文` and `100%` are remembered across restarts.
- Close it like any pane (its header's ×). It comes back with the next page.
- Agent statuses don't apply: the pane shows pages, not agents.

## Built from

- **One mod, `mods/am-view/`:** `mod.json`, `main.js` (the view), `core.js` (shared logic), `link.js` (link handler).
  - `mod.json`: `{"place": "none", "title": "HTML 回答", "link_handlers": [{"kind": "file", "pattern": "(?i)[\\\\/]\\.answer-me-with-html[\\\\/]pages[\\\\/][^\\\\/]+\\.html$"}]}`.
- **`main.js` has three roles, chosen by its props:**
  - **Watcher** (`{watch: true}`): a 0px block in the person's layout, `{"id": "am-view-watch", "type": "block", "size": {"px": 0}, "content": {"mod": "am-view", "props": {"watch": true}}}`, as the last child of a column with no `gap` or `divider`, so it leaves no seam. It renders an empty `div()`.
    - Its loop waits for `watchFolder(~/.answer-me-with-html)` or 5 s, whichever comes first, and cancels the watch on timeout.
    - It then waits 400 ms for a burst of writes to settle, and lists the pages folder.
    - A page that wasn't in the last listing is new. A changed path that is a page is touched.
    - If neither, it compares a fingerprint (length plus a hash of every 7th character) of the page now shown, and reloads it if the fingerprint changed.
  - **List** (`{list: true}`, optional): a layout block with every page in the folder, newest first, 50 at a time: a 42px header `HTML 回答` with `12 頁`, then rows of title (13px) and `12/28 14:09` (11px `dim`, from the stamp in the name). The page on screen has the `selected` fill and a 3px `accent` bar. A click runs `showPage`. It lists the folder every 5 s and reads each title once, again when that page is rewritten.
  - **Viewer** (no props): the pane. It reads shared `am-view.page` = `{path, n}` in `render`; a new `path|n` starts a load.
- **`core.js`:**
  - `pagesDir()`: `pages_dir` from `~/.answer-me-with-html/config.json`, else `~/.answer-me-with-html/pages`. Pages are `<slug>-YYYYMMDD-HHMMSS[-n].html`, sorted newest first by that stamp.
  - `readPage()`: `readTextFile` until the text ends with `</html>`, 20 tries 250 ms apart.
  - `extractSource()`: the page's `<textarea id="am-source">`, HTML entities decoded (`&amp;` last).
  - `toMarkdown()` turns the skill's extended Markdown into plain Markdown:
    - front matter → `# title` and `*subtitle*`;
    - `## Panel {span=2 …}` → the attributes dropped; `{table sort filter}` lines dropped;
    - table cells starting `ok` / `no` / `warn` → `✓` / `✗` / `!`;
    - `callout <info|ok|warn|err> [title]` → a quote led by `ℹ️ 說明` / `✅ 結論` / `⚠️ 注意` / `⛔ 錯誤`;
    - `ask` → a quote with the question in bold and `⭐` on suggested options;
    - `kv` → a bold-key list;
    - `timeline annot tree limits chart sequence flow state er class api html svg` → `*▸ <name> 圖（切到「圖」模式可看到繪製結果）*` over the source in a `text` block;
    - other fences stay code blocks.
  - `exportPng()`: `exec("node", [am.mjs, "export", page, "--png", dir], {timeout: 120000})`.
    - `am.mjs` is the newest version under `~/.claude/plugins/cache/answer-me-with-html/answer-me-with-html/<version>/answer-me-with-html/scripts/`.
    - `dir` is `<appHome>/am-view-cache/<page>/<n>/`. A new folder per version means `image()` never shows a stale picture.
    - It reads each PNG's size from its header, removes older exports of the page, and keeps 15 pages.
    - One export per `path|n` is shared by every viewer copy through a module-level map.
  - `showPage(path, pane?)`: `setShared("am-view.page", {path, n: Date.now() + counter})`. If the shown tab has no `am-view` pane: `run("pane.split", {direction: "right", mod: "am-view", props: {}, pane})`, then `run("pane.focus", {pane: <the focused pane before>})`.
  - `openInBrowser()`: `cmd /c start "" <path>` on Windows, `open` on macOS, `xdg-open` elsewhere.
- **`link.js`:** `handleLink(click)` → `showPage(click.link.path, click.source.pane)`, `"handled"`; anything not in the pages folder → `"pass"`.
- **Herdr functions:** `watchFolder`, `readTextFile`, `exec`, `fs/promises` (`readdir`, `exists`, `readFile`, `unlink`, `rmdir`), `shared` / `setShared`, `panes`, `focused`, `run` (`pane.split`, `pane.focus`, `pane.zoom`), `TextView.markdown`, `image`, `localStorage` (`am-view.mode`, `am-view.scale`).
- **Programs it runs:** `node` with the skill's own `am.mjs` (`export`), once per page version; the browser opener on request. No network calls.
- **Skill setting:** `am config set open off`, so the skill itself never opens the browser.

## Watch out

- Layout blocks get their props through `props()`, not `init`'s first argument. Reading `init(props)` made the watcher think it was a viewer, and nothing opened.
- Herdr can drop a pending folder watch (idle watches are reclaimed). Never wait on `watchFolder` alone: race it with a timer and list the folder every round, or pages stop opening after a while.
- On Windows an `am patch` (same file rewritten) can arrive as an event for the folder, not the file. Compare a fingerprint of the page on screen.
- `image()` resolves paths against the Herdr home and caches by path. Keep the PNGs under the home, outside `mods/` (saves there hot-reload the mod), and write each export to a new folder.
- `am export` draws a 1200 CSS px page at 2x. Fitted into half a window, the text is small; that is what `⤢` and `100%` are for.
- Do not use `overflow_scrollbar()` for `100%`: it squeezes the content to the pane's height, so nothing scrolls down. Use `overflow_scroll()` plus a `Scrollbar.new(<same id>)` in a relative box.
- `am export` needs Chrome, Chromium or Edge (`AM_CHROME` if it is somewhere unusual). Without one the pane falls back to text.
- `fs/promises` has no `stat`: order pages by the time stamp in their names, not by modification time.
- The first time Herdr sees a mod with `link_handlers`, it adds it to the shown personal layout's `link_handlers`. It may also dock a visible copy of the mod (a 320px block at the layout's root). Delete that block. Other personal layouts need `"link_handlers": ["am-view"]` added by hand.
- Shipped layouts are read-only, so they have no watcher block and the pane doesn't open by itself there. Clone the layout first (`layout.clone`) and add the block to the clone.
- The watcher reads only `~/.answer-me-with-html`. `AM_HOME` isn't visible to a mod, and pages written elsewhere with `-o` aren't seen.
- Tested on Windows 11 with Herdr 0.1.21 and the skill 0.6.2 and 0.6.4. The macOS and Linux paths (`open`, `xdg-open`) are written but not tested.

## Done when

- `herdr-app check mods/am-view` passes.
- After adding the watcher block and `layout.switch` to that layout, `herdr-app status` shows `"errors": []`.
- `am render` of a page with a table, a callout and a `flow` diagram opens the pane to the right within 5 s, drawn as in the browser, and `herdr-app status` still shows the terminal's pane as `focused_pane`.
- A second `am render` shows in the same pane; no second pane appears.
- `am patch` on the page on screen refreshes the pane with the new content.
- `文` shows the text version with `✓` / `!` in the table and the callout as a quote; `100%` shows the page at full size, scrolling both ways with a scrollbar on each axis; `⤢` zooms the pane.
- `am config get open` prints `off`, and no browser window opens.
