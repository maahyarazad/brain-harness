/** A plain click stays in the page; a click with a modifier (new tab, new window) is left to the browser. */
const isPlainClick = (e) => !(e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey);

/** The onClick of a link within the site. `before()` runs just before its page is left. */
export const follow = (navigate, to, before) => (e) => {
  if (!isPlainClick(e)) return;
  e.preventDefault();
  before?.();
  navigate(to);
};
