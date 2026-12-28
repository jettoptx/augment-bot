"""Bot-tab marker: every tab the bot opens or controls gets its title prefixed with 'I · '.

MARK_JS runs (a) via Page.addScriptToEvaluateOnNewDocument on the bot's own CDP session, so it is in place on every
new document of that tab, and (b) once via Runtime.evaluate for the page already loaded. It:
  * wraps the document.title setter so page scripts that set a title still get the prefix,
  * runs a MutationObserver on the document so <title> text edits / insertions are re-prefixed.
It is only ever applied to tabs the bot created (or the browser-use daemon's own dedicated tab). Never to the user's own tabs.
"""
PREFIX = "I \u00b7 "

MARK_JS = r"""
(() => {
  if (window.__botITabMark) return;
  Object.defineProperty(window, '__botITabMark', { value: true });
  const P = 'I \u00b7 ';
  const d = Object.getOwnPropertyDescriptor(Document.prototype, 'title');
  const raw = () => d.get.call(document);
  const strip = (s) => { s = String(s); while (s.startsWith(P)) s = s.slice(P.length); return s; };
  const fix = () => {
    try {
      if (!document.documentElement) return;
      const t = raw();
      if (!t.startsWith(P)) d.set.call(document, P + t);
    } catch (e) {}
  };
  try {
    Object.defineProperty(document, 'title', {
      configurable: true,
      get() { return raw(); },
      set(v) { d.set.call(document, P + strip(v)); },
    });
  } catch (e) {}
  const obs = new MutationObserver(fix);
  obs.observe(document, { subtree: true, childList: true, characterData: true });
  document.addEventListener('DOMContentLoaded', fix);
  window.addEventListener('load', fix);
  fix();
})();
"""


def mark_session(cdp, session_id):
    """cdp(method, session_id, **params). Marks the tab behind session_id; keep that session attached while it runs."""
    cdp("Page.enable", session_id)
    cdp("Page.addScriptToEvaluateOnNewDocument", session_id, source=MARK_JS)
    cdp("Runtime.evaluate", session_id, expression=MARK_JS)
