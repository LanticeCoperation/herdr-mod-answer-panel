// "Answer me with HTML" pages in a Herdr pane instead of the browser.
//  - props.watch: an invisible copy in the layout that watches the am pages folder and,
//    when a page is written (am render / am patch), shows it in a viewer pane.
//  - otherwise: the viewer. 「圖」shows the page as the browser draws it (am export --png),
//    「文」its Markdown source, drawn natively.
import { View, div, image } from "gpui-kit";
import { v_flex, h_flex, TextView } from "gpui-base";
import { theme, props, settings, checking, watchFolder, panes, focused, run } from "herdr";
import {
  amHome, pagesDir, listPages, isPage, samePath, baseName, extractSource, titleOf,
  toMarkdown, exportPng, readPage, showPage, current, openInBrowser,
} from "./core.js";

// Length plus a cheap hash: enough to tell that a page was rewritten in place (am patch).
const fingerprint = (text) => {
  if (!text) return null;
  let h = 0;
  for (let i = 0; i < text.length; i += 7) h = (h * 31 + text.charCodeAt(i)) | 0;
  return `${text.length}:${h}`;
};

const POLL_MS = 5000;

export default class AmView extends View {
  init(_p, cx) {
    // Layout blocks hand their props through props(), not init's argument.
    this.watch = Boolean((props() ?? {}).watch);
    if (this.watch) {
      if (!checking()) this.startWatch(cx);
      return;
    }
    this.mode = localStorage.getItem("am-view.mode") === "text" ? "text" : "image";
    this.actual = localStorage.getItem("am-view.scale") === "actual"; // 100%: CSS px, scroll sideways
    this.width = 600;
    this.loaded = null; // `${path}|${n}` now on screen (or loading)
    this.page = null; // { path, title, md, slices, error, exporting }
    this.pages = [];
  }

  // ---------------- watcher ----------------

  startWatch(cx) {
    cx.spawn(async (cx) => {
      let known = new Set(await listPages());
      this.prints = new Map();
      const shown0 = current()?.path;
      if (shown0) this.prints.set(shown0, fingerprint(await readPage(cx, shown0)));
      for (;;) {
        const dir = await pagesDir();
        // The pages folder appears with the first page: watch am's data folder until then.
        const root = samePath(dir.slice(0, amHome().length), amHome()) ? amHome() : dir;
        // A watch can be lost (reclaimed, refused, folder missing): never wait on it for more
        // than POLL_MS, and look at the folder listing every round anyway.
        let failed = false;
        const watch = watchFolder(root);
        const changed = await Promise.race([
          watch.catch(() => ((failed = true), null)),
          cx.sleep(POLL_MS).then(() => null),
        ]);
        if (changed === null) watch.cancel?.();
        if (failed) await cx.sleep(POLL_MS);
        await cx.sleep(400); // let a burst of writes settle
        const now = await listPages();
        const fresh = now.filter((p) => !known.has(p));
        const touched = [];
        if (changed) {
          const rootHit = changed.some((c) => samePath(c, root));
          for (const c of changed) if (!rootHit && (await isPage(c)) && now.some((p) => samePath(p, c))) touched.push(c);
        }
        known = new Set(now);
        let pick = fresh[0] ?? touched[touched.length - 1];
        // The page on screen rewritten in place: Windows may report only the folder.
        const shown = current()?.path;
        if (!pick && shown && now.some((p) => samePath(p, shown))) {
          const fp = fingerprint(await readPage(cx, shown));
          if (fp && this.prints.has(shown) && this.prints.get(shown) !== fp) pick = shown;
          if (fp) this.prints.set(shown, fp);
        }
        if (pick) {
          showPage(pick);
          this.prints.set(pick, fingerprint(await readPage(cx, pick)));
        }
      }
    });
  }

  // ---------------- viewer ----------------

  load(cx, cur) {
    const id = `${cur.path}|${cur.n}`;
    this.loaded = id;
    const keepSlices = this.page?.path === cur.path ? this.page.slices : null;
    this.page = { path: cur.path, title: baseName(cur.path), md: null, slices: keepSlices, error: null, exporting: true };
    cx.spawn(async (cx) => {
      const html = await readPage(cx, cur.path);
      if (this.loaded !== id) return;
      if (!html) {
        this.page = { ...this.page, error: "讀不到這個頁面（可能已被刪除）", exporting: false };
        cx.notify();
        return;
      }
      const src = extractSource(html);
      this.page = {
        ...this.page,
        title: titleOf(html) || this.page.title,
        md: src ? toMarkdown(src) : "*這個頁面沒有內嵌原始稿（例如影片頁）。請切到「圖」或用瀏覽器開啟。*",
      };
      this.pages = await listPages();
      cx.notify();
      try {
        const slices = await exportPng(cur.path, cur.n);
        if (this.loaded !== id) return;
        this.page = { ...this.page, slices, exporting: false, error: null };
      } catch (e) {
        if (this.loaded !== id) return;
        this.page = { ...this.page, exporting: false, error: `轉圖失敗，改顯示文字：${e?.message ?? e}` };
      }
      cx.notify();
    });
  }

  step(by) {
    const list = this.pages;
    const at = list.findIndex((p) => samePath(p, this.page?.path));
    const next = list[at + by];
    if (next) showPage(next);
  }

  myPane() {
    const tab = focused()?.tab;
    return panes().find((p) => p.mod === "am-view" && p.tab === tab) ?? null;
  }

  setMode(mode, cx) {
    this.mode = mode;
    localStorage.setItem("am-view.mode", mode);
    cx.notify();
  }

  button(id, label, onClick, { active = false, disabled = false } = {}) {
    const t = theme();
    return div()
      .id(id)
      .flex_none()
      .px(8)
      .h(24)
      .flex()
      .items_center()
      .rounded(4)
      .text_size(12)
      .border(1)
      .border_color(active ? t.accent : t.border)
      .text_color(disabled ? t.dim : active ? t.accent : t.foreground)
      .when(active, (d) => d.bg(t.selected))
      .when(!disabled, (d) => d.cursor_pointer().hover((s) => s.bg(t.hover)).on_click((_e, cx) => onClick(cx)))
      .child(label);
  }

  render(cx) {
    if (this.watch) return div();
    const t = theme();
    const cur = current();
    if (cur?.path && `${cur.path}|${cur.n}` !== this.loaded) this.load(cx, cur);
    const page = this.page;
    const at = page ? this.pages.findIndex((p) => samePath(p, page.path)) : -1;
    const showImages = this.mode === "image" && page?.slices?.length;
    const zoom = Number(settings()?.zoom) > 0 ? Number(settings().zoom) : 1;
    const w = Math.max(120, this.width / zoom - 2);

    const header = h_flex()
      .flex_none()
      .h(36)
      .px(10)
      .gap(6)
      .items_center()
      .bg(t.chrome)
      .border_b_1()
      .border_color(t.border)
      .child(
        div().flex_1().min_w(0).truncate().text_size(13).font_weight(600).text_color(t.foreground)
          .child(page ? page.title : "HTML 回答"),
      )
      .when(Boolean(page?.exporting), (d) => d.child(div().flex_none().text_size(11).text_color(t.dim).child("轉圖中…")))
      .child(this.button("am-older", "◀", () => this.step(1), { disabled: at < 0 || at >= this.pages.length - 1 }))
      .child(this.button("am-newer", "▶", () => this.step(-1), { disabled: at <= 0 }))
      .child(this.button("am-image", "圖", (cx) => this.setMode("image", cx), { active: this.mode === "image" }))
      .child(this.button("am-text", "文", (cx) => this.setMode("text", cx), { active: this.mode === "text" }))
      .child(this.button("am-actual", "100%", (cx) => {
        this.actual = !this.actual;
        localStorage.setItem("am-view.scale", this.actual ? "actual" : "fit");
        cx.notify();
      }, { active: this.actual, disabled: !showImages }))
      .child(this.button("am-zoom", this.myPane()?.zoomed ? "⤡" : "⤢", () => {
        const me = this.myPane();
        if (me) run("pane.zoom", { pane: me.pane });
      }, { active: Boolean(this.myPane()?.zoomed) }))
      .child(this.button("am-browser", "瀏覽器", () => page && openInBrowser(page.path), { disabled: !page }));

    let body;
    if (!page) {
      body = div().p(16).text_size(13).text_color(t.muted)
        .child("等待 answer-me-with-html 產生頁面。新頁面會自動顯示在這裡。");
    } else if (showImages) {
      body = v_flex().children(
        page.slices.map((s, i) => {
          // am export draws at 2x: s.w / 2 is the page's own CSS width.
          const iw = this.actual ? Math.max(w, s.w / 2) : w;
          return image(s.path).w(iw).h(Math.round((iw * s.h) / s.w)).flex_none().id(`am-slice-${i}`);
        }),
      );
    } else {
      body = v_flex()
        .p(16)
        .gap(10)
        .when(Boolean(page.error) && this.mode === "image", (d) =>
          d.child(div().text_size(12).text_color(t.blocked).child(page.error)))
        .when(this.mode === "image" && page.exporting && !page.error, (d) =>
          d.child(div().text_size(12).text_color(t.dim).child("正在轉成圖片，先顯示文字…")))
        .child(
          page.md == null
            ? div().text_size(13).text_color(t.dim).child("讀取中…")
            : div().text_size(14).text_color(t.foreground)
                .child(TextView.markdown(`am-md-${this.loaded}`, page.md).selectable(true)),
        );
    }

    return v_flex()
      .id("am-root")
      .size_full()
      .bg(t.background)
      .on_size_change((size, cx) => {
        if (Math.abs(size.width - this.width) > 1) {
          this.width = size.width;
          cx.notify();
        }
      })
      .child(header)
      .child(div().id("am-scroll").flex_1().min_h(0).when(Boolean(showImages && this.actual), (d) => d.overflow_scrollbar()).when(!(showImages && this.actual), (d) => d.overflow_y_scrollbar()).child(body));
  }
}
