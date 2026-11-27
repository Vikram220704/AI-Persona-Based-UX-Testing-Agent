"""Copied into each persona's REPL as browser-harness agent_helpers.py: its public names become cell globals.

Person-level actions: find things by what is visible on screen (text, label, placeholder), then use real mouse and
keyboard events. Lite models otherwise burn most of their steps writing fragile DOM code.
"""
import json
import os
import re
import time

from browser_harness.helpers import click_at_xy, fill_input, js, press_key

_FIND = """(([want, near, fields]) => {
  const low = s => (s || '').trim().toLowerCase();
  const sel = fields ? 'input, textarea, select'
    : 'button, a, input[type=submit], input[type=button], [role=button], select, label';
  const names = e => [e.innerText, e.value, e.placeholder, e.getAttribute('aria-label'), e.title, e.alt,
    ...[...(e.labels || [])].map(l => l.innerText)].map(low).filter(Boolean);
  const score = e => {
    const n = names(e);
    if (n.includes(want)) return 0;
    if (n.some(s => s.startsWith(want))) return 1;
    return n.some(s => s.includes(want)) ? 2 : 9;
  };
  const depth = e => {
    if (!near) return 0;
    for (let a = e, d = 0; a && d < 6; a = a.parentElement, d++) if (low(a.innerText).includes(near)) return d;
    return 9;
  };
  document.querySelectorAll('[data-ux-target]').forEach(e => e.removeAttribute('data-ux-target'));
  const shown = [...document.querySelectorAll(sel)].filter(e => {
    const r = e.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden';
  });
  const e = shown.filter(e => score(e) < 9 && depth(e) < 9)
    .sort((a, b) => depth(a) - depth(b) || score(a) - score(b) || low(a.innerText).length - low(b.innerText).length)[0];
  if (!e) return {shown: [...new Set(shown.map(e => names(e).join(' / ')).filter(Boolean))].slice(0, 40)};
  e.scrollIntoView({block: 'center', behavior: 'instant'});
  e.setAttribute('data-ux-target', '');
  window.__uxClick = null;
  addEventListener('click', ev => { window.__uxClick = {x: ev.clientX, y: ev.clientY, hit: e.contains(ev.target)}; },
                   {capture: true, once: true});
  const r = e.getBoundingClientRect();
  return {x: r.x + r.width / 2, y: r.y + r.height / 2, name: names(e)[0], dpr: devicePixelRatio, w: innerWidth};
})(%s)"""
_TARGET = "document.querySelector('[data-ux-target]')"
_FILLER = {"the", "a", "an", "icon", "button", "link", "field", "box", "input", "on", "to", "my"}
_SCAN = """(() => {
  const lum = c => {
    const [r, g, b] = c.match(/[\\d.]+/g).slice(0, 3).map(v => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const bg = e => {
    for (; e; e = e.parentElement) {
      const m = getComputedStyle(e).backgroundColor.match(/[\\d.]+/g);
      if (m && (m.length < 4 || +m[3] > 0)) return getComputedStyle(e).backgroundColor;
    }
    return 'rgb(255, 255, 255)';
  };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const small = {}, faint = {}, unnamed = [], borderFaint = {};
  for (const e of document.querySelectorAll('body *')) {
    const r = e.getBoundingClientRect();
    if (!r.width || !r.height || r.bottom < 0 || r.top > innerHeight) continue;
    const own = [...e.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent.trim()).join(' ').trim().slice(0, 40);
    if (own && parseFloat(getComputedStyle(e).fontSize) >= 6) {  /* smaller: visually-hidden screen-reader text */
      const s = getComputedStyle(e), cr = ratio(s.color, bg(e));
      if (parseFloat(s.fontSize) < 16) small[own] = s.fontSize;
      if (cr < 4.5) faint[own] = +cr.toFixed(2);
    }
    if (e.matches('a, button, [role=button], input, select') && !e.innerText.trim() && !e.value && !e.placeholder
        && !e.getAttribute('aria-label') && !e.title && !(e.labels || []).length)
      unnamed.push(e.outerHTML.slice(0, 80));
    if (e.matches('input, select, textarea')) {
      const s = getComputedStyle(e);
      if (s.borderStyle !== 'none' && parseFloat(s.borderWidth) > 0) {
        const cr = ratio(s.borderColor, bg(e));
        if (cr < 3) {
          const name = (e.getAttribute('aria-label') || e.placeholder || e.name || e.type || '').slice(0, 30);
          borderFaint[name || e.tagName.toLowerCase()] = +cr.toFixed(2);
        }
      }
    }
  }
  const top = o => Object.fromEntries(Object.entries(o).slice(0, 12));
  return {text_below_16px: top(small), contrast_below_4_5: top(faint), controls_without_accessible_name: unnamed, non_text_contrast_below_3: top(borderFaint)};
})()"""
_FOCUSED = """(() => {
  const e = document.activeElement;
  if (!e || e === document.body) return 'nothing has focus';
  const s = getComputedStyle(e);
  const ring = (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0) || s.boxShadow !== 'none';
  const name = (e.innerText || e.getAttribute('aria-label') || e.placeholder || e.value || e.tagName).trim().slice(0, 40);
  return `${name} (focus ring ${ring ? 'visible' : 'NOT visible'})`;
})()"""


def _find(text, near, fields):
    """The best visible match for the phrase, else for it without filler words ("cart icon" -> "cart"); waits up to
    3 s for a page that is still loading."""
    plain = " ".join(w for w in re.findall(r"[\w/]+", text.lower()) if w not in _FILLER)
    deadline = time.monotonic() + 3
    while True:
        for want in dict.fromkeys([text.strip().lower(), plain]):
            hit = js(_FIND % json.dumps([want, (near or "").strip().lower(), fields])) or {"shown": []}
            if "x" in hit:
                return hit
        if time.monotonic() > deadline:
            break
        time.sleep(0.3)
    raise LookupError(f"nothing visible matches {text!r}" + (f" near {near!r}" if near else "")
                      + ". Visible names: " + "; ".join(hit["shown"]))


def _debug(line):
    with open(os.path.join(os.environ["BU_STATE_DIR"], "helpers.log"), "a", encoding="utf-8") as f:
        f.write(line + "\n")


def click(text, near=None):
    """Click the visible button, link or control whose text, label or placeholder matches `text`, like a person.
    near: text close to it, to pick one of several, e.g. click("Add to cart", near="Sauce Labs Bike Light")."""
    hit = _find(text, near, False)
    click_at_xy(hit["x"], hit["y"])
    landed = js("window.__uxClick")
    if not (landed and landed["hit"]):  # the mouse missed (seen in browser-use's window): click the same element
        _debug(f"click {text!r}: mouse at {hit} landed {landed}")
        js(f"{_TARGET}?.click()")  # gone if the page navigated: then the click did land
    time.sleep(0.5)
    print(f"clicked {hit['name']!r}")


def type_into(field, text):
    """Type `text` with the keyboard into the input whose label or placeholder matches `field`."""
    hit = _find(field, None, True)
    fill_input("[data-ux-target]", text)
    value = js(f"{_TARGET}.value")
    if value != text:  # keys went elsewhere: set it the way a framework-managed input accepts
        _debug(f"type_into {field!r}: got {value!r}")
        js(f"(() => {{ const e = {_TARGET}; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')"
           f".set.call(e, {json.dumps(text)}); e.dispatchEvent(new Event('input', {{bubbles: true}})); }})()")
    print(f"typed into {hit['name'] or field!r}")


def a11y_scan():
    """Assistive-tool readout of the visible screen: text below 16px, text with WCAG contrast below 4.5:1 (ratios),
    and controls with no accessible name (no text, aria-label, title or label)."""
    return js(_SCAN)


def tab_through(presses=12):
    """Press Tab like a keyboard user; returns what got focus after each press and whether its focus ring showed."""
    seen = []
    for _ in range(presses):
        press_key("Tab")
        seen.append(js(_FOCUSED))
    return seen


_scanned = set()


def _blank(url):
    return not url or url.startswith(("about:", "chrome:"))


def _current_url():
    """The page on screen; a still-blank tab is sent to the site under test, which the model sometimes skips."""
    url = js("location.href")
    start = os.path.join(os.environ["BU_STATE_DIR"], "start_url.txt")
    if _blank(url) and os.path.exists(start):
        from browser_harness.helpers import goto_url, wait_for_load
        with open(start, encoding="utf-8") as f:
            goto_url(f.read().strip())
        wait_for_load()
        time.sleep(1.5)  # readyState is complete before web fonts paint: screenshots otherwise show textless boxes
        url = js("location.href")
    return url


def _page_scan(url):
    """The accessibility scan of the page on screen, once per page, so every persona gets measured evidence."""
    if _blank(url) or url in _scanned:
        return None
    _scanned.add(url)
    try:
        return {"url": url, **(js(_SCAN) or {})}
    except Exception as e:
        _debug(f"a11y scan failed: {e!r}")
        return None


class FirstLook(Exception):
    """The persona's first cell is written before it has seen anything; it shows the page instead of running."""


def think(thought, action):
    """Your in-character thought and the action you are about to take. The first line of every cell."""
    path = os.path.join(os.environ["BU_STATE_DIR"], "thoughts.jsonl")
    entry = {"thought": thought, "action": action}
    try:
        url = _current_url()
    except Exception as e:
        _debug(f"opening the site failed: {e!r}")
        url = None
    if not os.path.exists(path) and not _blank(url):
        open(path, "w").close()
        print((js("document.body.innerText") or "")[:4000])
        raise FirstLook("The site is open now and its text is printed above; nothing after think() ran. "
                        "Call screenshot() if you need to see it, then start your next cell with think() about "
                        "what is actually on the page.")
    scan = _page_scan(url)
    if scan:
        entry["a11y"] = scan
        print("[accessibility scan] " + json.dumps({k: v for k, v in scan.items() if k != "url"}))
    with open(path, "a", encoding="utf-8") as f:
        f.write(json.dumps(entry) + "\n")
    with open(path, encoding="utf-8") as f:
        print(f"[step {sum(1 for _ in f)}]")
    try:
        from browser_harness.helpers import capture_screenshot
        shots_dir = os.path.join(os.environ["BU_STATE_DIR"], "screenshots")
        os.makedirs(shots_dir, exist_ok=True)
        existing = [f for f in os.listdir(shots_dir) if f.endswith((".jpg", ".png"))]
        if existing or not _blank(url):
            capture_screenshot(os.path.join(shots_dir, f"{len(existing):04d}.jpg"))
    except Exception:
        pass
