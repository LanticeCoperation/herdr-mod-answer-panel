# Answer panel

A [Herdr](https://herdr.dev) mod that shows pages from the
[Answer me with HTML](https://github.com/QingYunA/answer-me-with-html) Claude Code skill
in a pane beside your terminal, instead of opening the browser.

![Answer panel](preview.png)

- A new page opens in a pane to the right of the terminal you're in, drawn as the browser would
  draw it: diagrams, tables, callouts. The keyboard stays in your terminal.
- The next page reuses the same pane, and `am patch` refreshes it in place.
- `文` switches to a text version, drawn natively and selectable. `100%` shows the page at full size.
  `⤢` zooms the pane, `◀ ▶` steps through earlier pages, and `瀏覽器` still opens the browser when you want it.
- Ctrl-click (Cmd-click) a page link in the terminal to open it in the pane.
- Optional: a block with `{ "mod": "am-view", "props": { "list": true } }` anywhere in your layout lists every page; a click opens one.

How it's built, and how to rebuild it from scratch: [RECIPE.md](RECIPE.md).

## Needs

- Herdr 0.1.21 or later.
- The **Answer me with HTML** plugin in Claude Code.
- Chrome, Chromium or Edge, for the picture view (`am export --png`). Without one, the pane shows the text view.
- Tested on Windows 11. The macOS and Linux paths are written but not tested.

## What it runs and reads

- It runs `node <the skill's am.mjs> export <page> --png <cache>` once for each page version.
  It runs the system browser opener only when you press `瀏覽器`.
- It reads `~/.answer-me-with-html/`: the skill's pages and its `config.json`.
- It writes PNG slices to `~/.config/herdr-app/am-view-cache/` and keeps the latest 15 pages.
- It makes no network calls.

## Install

Ask your agent to add `herdr.dev/mods/LanticeCoperation/herdr-mod-answer-panel`, or by hand:

1. Copy `mods/am-view` to `~/.config/herdr-app/mods/am-view`.
2. Stop the skill from opening the browser:
   `node ~/.claude/plugins/cache/answer-me-with-html/answer-me-with-html/<version>/answer-me-with-html/scripts/am.mjs config set open off`
   (or ask Claude: `/answer-me-with-html config open off`).
3. In each personal layout you use (`layouts/<name>.json`; clone a shipped one first with `layout.clone`):
   - Add this block as the last child of a column that has no `gap` and no `divider`
     (in a clone of `main`, the `work` column):
     ```json
     { "id": "am-view-watch", "type": "block", "size": { "px": 0 },
       "content": { "mod": "am-view", "props": { "watch": true } } }
     ```
   - Make sure the root has `"link_handlers": ["am-view"]`.
   - If Herdr docked a visible `am-view` block when it first saw the mod, delete it.
4. Run `herdr-app check ~/.config/herdr-app/mods/am-view` and check that `herdr-app status` shows `"errors": []`.

## 中文說明

讓 Answer me with HTML 產生的頁面直接顯示在 Herdr 終端機旁邊的面板，不再開瀏覽器。

- 新頁面會在目前終端機右邊開一個面板，用瀏覽器的畫法顯示（流程圖、表格、提示框都有），鍵盤焦點留在終端機。
- 下一頁會沿用同一個面板；`am patch` 修改頁面時，面板會自動更新。
- 「文」切換成可選取的文字版。「100%」用原尺寸顯示。⤢ 把面板放大。◀ ▶ 看之前的頁面。「瀏覽器」需要時一樣可以開瀏覽器。
- 安裝步驟和需求同上；在版面裡加的那個 0px 區塊是自動開面板的關鍵。

## License

MIT
