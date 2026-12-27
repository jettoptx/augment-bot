// JEV tab group helper (MV3). Uses chrome.tabs + chrome.tabGroups only: no host permissions, no content scripts, no network.
// Rule (owner): bot tabs live ONLY in the JEV group. If the group is missing/closed, recreate it (title 'JEV', color 'yellow').
// A bot tab is one whose title starts with 'I · ' (set by ~/.grok/browser-use/botmark.py), or one the launcher names
// through jevClaim(tabId) / jevSweep() (called over CDP on this service worker) or a runtime message {type:'jev-claim'}.
const TITLE = 'JEV';
const PREFIX = 'I \u00b7 ';
const COLOR = 'yellow'; // closest to the amber the existing group uses; only applied when the group has to be recreated

let chain = Promise.resolve();
const serial = (fn) => (chain = chain.then(fn, fn).catch((e) => console.warn('jev-group:', e)));

async function findGroup(preferWindowId) {
  const groups = await chrome.tabGroups.query({ title: TITLE });
  if (!groups.length) return null;
  return groups.find((g) => g.windowId === preferWindowId) || groups[0];
}

async function keepLeftAndOpen(group) {
  try { await chrome.tabGroups.update(group.id, { collapsed: false }); } catch (e) {}
  try {
    const pinned = (await chrome.tabs.query({ windowId: group.windowId, pinned: true })).length;
    await chrome.tabGroups.move(group.id, { index: pinned, windowId: group.windowId });
  } catch (e) { /* already leftmost or pinned-tab constraint */ }
}

async function claim(tabId) {
  const tab = await chrome.tabs.get(tabId);
  let group = await findGroup(tab.windowId);
  if (group) {
    if (tab.groupId !== group.id) await chrome.tabs.group({ groupId: group.id, tabIds: [tabId] });
  } else {
    const id = await chrome.tabs.group({ tabIds: [tabId], createProperties: { windowId: tab.windowId } });
    await chrome.tabGroups.update(id, { title: TITLE, color: COLOR, collapsed: false });
    group = await chrome.tabGroups.get(id);
  }
  await keepLeftAndOpen(await chrome.tabGroups.get(group.id));
}

function maybeClaim(tab) {
  if (tab && tab.id != null && (tab.title || '').startsWith(PREFIX)) serial(() => claim(tab.id));
}

chrome.tabs.onUpdated.addListener((tabId, info, tab) => { if (info.title || info.status) maybeClaim(tab); });
chrome.tabs.onCreated.addListener(async (tab) => {
  // a tab opened from a tab that is already in JEV stays in JEV
  if (tab.openerTabId == null) return;
  try {
    const opener = await chrome.tabs.get(tab.openerTabId);
    const g = opener.groupId >= 0 ? await chrome.tabGroups.get(opener.groupId) : null;
    if (g && g.title === TITLE) serial(() => claim(tab.id));
  } catch (e) {}
});

// Called by the launcher over CDP (Runtime.evaluate on this service worker): group every 'I · ' tab now.
globalThis.jevSweep = () => serial(async () => {
  const tabs = await chrome.tabs.query({});
  for (const t of tabs) if ((t.title || '').startsWith(PREFIX)) await claim(t.id);
  return tabs.filter((t) => (t.title || '').startsWith(PREFIX)).length;
});
globalThis.jevClaim = (tabId) => serial(() => claim(tabId));
chrome.runtime.onMessage.addListener((m, _s, reply) => {
  if (m && m.type === 'jev-claim' && m.tabId != null) serial(() => claim(m.tabId)).then(() => reply({ ok: true }));
  else if (m && m.type === 'jev-sweep') globalThis.jevSweep().then(() => reply({ ok: true }));
  return true;
});
chrome.runtime.onStartup.addListener(() => globalThis.jevSweep());
chrome.runtime.onInstalled.addListener(() => globalThis.jevSweep());
