// Ctrl-click (Cmd-click) on an "Answer me with HTML" page link in a terminal:
// show it in the am-view pane beside that terminal instead of the browser.
import { showPage, isPage } from "./core.js";

export async function handleLink(click) {
  const path = click?.link?.path;
  if (!path || !(await isPage(path))) return "pass";
  showPage(path, click.source?.pane ?? undefined);
  return "handled";
}
