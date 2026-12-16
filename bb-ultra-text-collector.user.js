// ==UserScript==
// @name         BB Ultra Discussion Text Collector
// @namespace    clawdia.cscc
// @version      0.5.1
// @description  Collects every discussion post and reply, with or without student names, into one panel you can copy into Word
// @match        https://courses.cscc.edu/*
// @match        https://*.blackboard.com/*
// @noframes
// @grant        none
// ==/UserScript==

// What this does:
//   1. On a discussion page, asks Blackboard for the posts and replies, using
//      your own login. It only reads. It never changes or sends anything.
//   2. If Blackboard will not answer, opens the collapsed replies on the page
//      and reads the text from the screen instead.
//   3. Shows the text two ways. "Without names" (the default) leaves out author
//      names and replaces classmates' names inside the text with [name]. This is
//      a best effort, so always read the result. "With names" adds each author's
//      name and username so responses can be matched to grades.
//      Post and reply numbers are the same in both.

(function () {
  'use strict';

  const VERSION = '0.5.1';
  const PANEL_ID = 'cc-collector-panel';
  const BAR_ID = 'cc-collector-bar';
  const API = '/learn/api/public/v1/';
  const MAX_DEPTH = 12;   // levels of reply-to-a-reply
  const PARALLEL = 4;     // requests at a time, to go easy on Blackboard

  const words = (t) => (t || '').trim().split(/\s+/).filter(Boolean).length;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);

  // ---------------------------------------------------------------- names

  // First names that are also ordinary words, months, places or companies.
  // These are replaced only where they are clearly a person's name.
  const AMBIGUOUS = new Set(('will may mark grace hope faith joy art bill frank rich ' +
    'grant chance chase drew dean earnest ernest guy jack jean gene april june august summer ' +
    'autumn dawn rose lily daisy ivy holly ginger amber ruby pearl crystal jade olive ' +
    'sky skye rain star angel christian major king prince justice destiny trinity ' +
    'harmony melody carol penny rob pat sue ray rusty sandy stormy miles wade lane ' +
    'forest hunter mason taylor tyler carter parker cooper porter page paige reed ' +
    'morgan mercedes wendy dell ford lincoln austin dallas houston denver boston paris london brooklyn ' +
    'madison sydney florence georgia virginia carolina dakota montana phoenix jordan israel ' +
    'china asia india kenya chad victor victoria price cash price buck sterling ' +
    'harley royal noble honor true ever an so do see long young in to my can').split(' '));

  const GREETING_STOP = new Set(('everyone everybody all class classmates there team folks guys friends ' +
    'professor prof dr mr mrs ms again you for to so the and this that your it i we my very much both ' +
    'great good nice excellent hello hi hey thanks thank dear students peers group post response reply ' +
    'point points job work question answer sharing').split(' '));

  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const L = '(?<![\\p{L}\\p{N}])';
  const R = '(?![\\p{L}\\p{N}])';
  const CUE = '(?:hi|hello|hey|dear|thanks|thank you|welcome|well said|well done|good job|great job|' +
    'nice job|great post|good post|nice post|great point|good point|agree with|agreed with|' +
    'disagree with|said by|mentioned by|posted by|according to)';

  // people: [{given:[...], family}] -> function(text) -> {text, count}
  function makeRedactor(people) {
    const full = new Set();
    const plain = new Set();   // safe to replace anywhere when capitalized
    const careful = new Set(); // replace only after a greeting or alone on a line
    const family = new Set();
    people.forEach((p) => {
      const fam = (p.family || '').trim();
      if (fam.length > 1) family.add(fam);
      (p.given || []).forEach((raw) => {
        const g = (raw || '').trim();
        if (!g) return;
        if (fam) { full.add(g + ' ' + fam); full.add(fam + ', ' + g); full.add(fam + ' ' + g); }
        const first = g.split(/\s+/)[0];
        if (fam && first !== g) full.add(first + ' ' + fam);
        [g, first].forEach((n) => {
          if (n.replace(/[^\p{L}]/gu, '').length < 2) return;
          (n.length < 3 || AMBIGUOUS.has(n.toLowerCase()) ? careful : plain).add(n);
        });
      });
    });
    const alt = (set) => Array.from(set).sort((a, b) => b.length - a.length)
      .map((n) => esc(n).replace(/\s+/g, '\\s+')).join('|');
    const everyFirst = new Set([...plain, ...careful]);
    const rules = [];
    const add = (re, fn) => rules.push([re, fn]);
    add(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, () => '[email]');
    add(/(?<!\d)(?:\+?1[ .-]?)?(?:\(\d{3}\) ?|\d{3}[ .-])\d{3}[ .-]\d{4}(?!\d)/g, () => '[phone]');
    if (full.size) add(new RegExp(L + '(?:' + alt(full) + ')' + R, 'giu'), () => '[name]');
    if (family.size) {
      add(new RegExp(L + '(professor|prof\\.?|dr\\.?|mr\\.?|mrs\\.?|ms\\.?|miss)\\s+(?:' + alt(family) + ')' + R, 'giu'),
        (m, t) => t + ' [name]');
    }
    if (everyFirst.size) {
      add(new RegExp(L + '(' + CUE + ')([,\\s]+)(?:' + alt(everyFirst) + ')' + R, 'giu'),
        (m, a, b) => a + b + '[name]');
      add(new RegExp('^([ \\t~*-]*)(?:' + alt(new Set([...everyFirst, ...family])) + ')([ \\t]*[,.!:]?[ \\t]*)$', 'gimu'),
        (m, a, b) => a + '[name]' + b);
    }
    if (plain.size) {
      // Capitalized first name, but not "Steve Jobs" when the classmate is Steve Lee.
      const caps = Array.from(plain).flatMap((n) => [n, n.toUpperCase()]);
      add(new RegExp(L + '(?:' + alt(new Set(caps)) + ')' + R + '(?!\\s\\p{Lu}\\p{Ll})', 'gu'), () => '[name]');
    }
    // Nicknames after a greeting: "Hi Jojo," even if Jojo is not on the class list.
    add(/(?<![\p{L}\p{N}])((?:[Hh]i|[Hh]ello|[Hh]ey|[Dd]ear|[Tt]hanks|[Tt]hank you),?[ \t]+)(\p{Lu}[\p{L}'\u2019-]+)(?=[ \t]*(?:[,!.:;\n]|$))/gu,
      (m, a, n) => GREETING_STOP.has(n.toLowerCase()) ? m : a + '[name]');
    return (text) => {
      let count = 0;
      rules.forEach(([re, fn]) => {
        text = text.replace(re, (...a) => {
          const out = fn(...a);
          if (out !== a[0]) count++;
          return out;
        });
      });
      return { text, count };
    };
  }

  // ------------------------------------------------- reading from Blackboard

  async function getJson(path) {
    const url = new URL(path, location.origin);
    if (url.origin !== location.origin || !url.pathname.startsWith('/learn/api/')) {
      throw new Error('blocked address');
    }
    for (let attempt = 0; ; attempt++) {
      const r = await fetch(url.href, { credentials: 'same-origin', headers: { Accept: 'application/json' } });
      if ((r.status === 429 || r.status >= 500) && attempt < 3) { await sleep(800 * (attempt + 1)); continue; }
      if (!r.ok) { const e = new Error('HTTP ' + r.status); e.status = r.status; throw e; }
      return r.json();
    }
  }

  async function getAll(path) {
    const out = [];
    const seen = new Set();
    let next = path;
    while (next && !seen.has(next)) {
      seen.add(next);
      const d = await getJson(next);
      out.push(...(d.results || []));
      next = d.paging && d.paging.nextPage;
    }
    return out;
  }

  async function pool(items, fn) {
    let i = 0;
    await Promise.all(Array.from({ length: Math.min(PARALLEL, items.length) }, async () => {
      while (i < items.length) await fn(items[i++]);
    }));
  }

  function idsFromUrl() {
    const s = decodeURIComponent(location.pathname + location.search + location.hash);
    const c = s.match(/courses?\/(_\d+_\d+)/i) || s.match(/course_?id=(_\d+_\d+)/i);
    const courseId = c ? c[1] : null;
    const others = Array.from(new Set(s.match(/_\d+_\d+/g) || [])).filter((x) => x !== courseId);
    // the id right after "discussion" is the likeliest
    const d = s.match(/discussions?\/(_\d+_\d+)/i);
    if (d) others.sort((a, b) => (b === d[1]) - (a === d[1]));
    return { courseId, others, looksLikeDiscussion: /discussion/i.test(s) };
  }

  const tidy = (t) => (t || '').replace(/\s+/g, ' ').trim().toLowerCase();

  // Returns {discussion} or {choices} or {} (not a discussion page).
  async function findDiscussion(ids) {
    if (!ids.courseId || !ids.looksLikeDiscussion) return {};
    const base = API + 'courses/' + ids.courseId + '/discussions';
    let list = null;
    try { list = await getAll(base + '?limit=100'); } catch (e) { list = null; }
    if (list) {
      for (const id of ids.others) {
        const hit = list.find((d) => d.id === id || d.contentId === id);
        if (hit) return { discussion: hit };
      }
    }
    for (const id of ids.others) {
      try { return { discussion: await getJson(base + '/' + id) }; } catch (e) { /* try the next id */ }
    }
    if (!list) throw new Error('Blackboard did not share the discussion list');
    const heads = new Set(Array.from(document.querySelectorAll('h1,h2,h3,[role="heading"]'))
      .filter((h) => !isOurs(h)).map((h) => tidy(h.textContent)));
    const byTitle = list.filter((d) => d.title && heads.has(tidy(d.title)));
    if (byTitle.length === 1) return { discussion: byTitle[0] };
    return { choices: list };
  }

  const bodyOf = (m) => {
    const b = m.body;
    if (b && typeof b === 'object') return b.rawText || b.displayText || b.text || '';
    return b || m.text || '';
  };
  const authorOf = (m) => m.userId || m.creatorUserId || m.creatorId || m.authorId || '';

  const BLOCKS = new Set(['P', 'DIV', 'LI', 'UL', 'OL', 'TABLE', 'TR', 'BLOCKQUOTE', 'PRE',
    'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'SECTION', 'ARTICLE']);

  function nodeText(node) {
    let t = '';
    node.childNodes.forEach((n) => {
      if (n.nodeType === 3) { t += n.nodeValue.replace(/\s+/g, ' '); return; }
      if (n.nodeType !== 1) return;
      const tag = n.tagName.toUpperCase();
      if (tag === 'SCRIPT' || tag === 'STYLE') return;
      if (tag === 'BR') { t += '\n'; return; }
      if (tag === 'LI') { t += '\n- ' + nodeText(n).trim() + '\n'; return; }
      if (tag === 'TD' || tag === 'TH') { t += nodeText(n).trim() + '\t'; return; }
      t += BLOCKS.has(tag) ? '\n' + nodeText(n) + '\n' : nodeText(n);
    });
    return t;
  }
  const clean = (t) => t.replace(/[\u00a0]/g, ' ').replace(/[\u200b\ufeff]/g, '')
    .replace(/[ \t]+\n/g, '\n').replace(/\n[ \t]+/g, '\n').replace(/\n{2,}/g, '\n').trim();
  // DOMParser builds an inactive document: nothing in a post can run or load.
  const htmlToText = (html) => clean(nodeText(new DOMParser().parseFromString(html, 'text/html').body));

  async function readMessages(courseId, discussionId, progress) {
    const base = API + 'courses/' + courseId + '/discussions/' + discussionId + '/messages';
    const published = (m) => !m.status || /^published$/i.test(m.status);
    const fetchList = async (path) => {
      try { return await getAll(path + '?limit=100&status=Published'); } catch (e) {
        if (e.status !== 400) throw e;
        return getAll(path + '?limit=100');
      }
    };
    const msgs = new Map(); // id -> {m, parent}
    let failed = 0;
    const keep = (list, parent) => {
      const fresh = [];
      list.forEach((m) => {
        if (!m || !m.id || !published(m) || m.id === parent) return;
        const known = msgs.get(m.id);
        const p = m.parentId || parent || null;
        if (known) { if (parent) known.parent = p; return; }
        msgs.set(m.id, { m, parent: p });
        fresh.push(m.id);
      });
      return fresh;
    };
    let level = keep(await fetchList(base), null);
    for (let depth = 1; level.length && depth <= MAX_DEPTH; depth++) {
      const next = [];
      await pool(level, async (id) => {
        try { next.push(...keep(await fetchList(base + '/' + id + '/replies'), id)); } catch (e) { failed++; }
        progress(msgs.size);
      });
      level = next;
    }
    if (level.length) failed += level.length;
    return { msgs, failed };
  }

  async function readRoster(courseId) {
    const rows = await getAll(API + 'courses/' + courseId +
      '/users?limit=100&expand=user&fields=userId,courseRoleId,user.userName,user.name');
    const people = [];
    const roles = new Map();
    const who = new Map();
    rows.forEach((r) => {
      roles.set(r.userId, r.courseRoleId || '');
      const n = (r.user && r.user.name) || {};
      const full = [n.family, n.given].filter(Boolean).join(', ');
      const login = (r.user && r.user.userName) || '';
      if (full || login) who.set(r.userId, (full || 'Name not listed') + (login ? ' (' + login + ')' : ''));
      if (n.given || n.family) people.push({ given: [n.given, n.other, n.preferredGiven], family: n.family });
    });
    return { people, roles, who };
  }

  // Never put a name on a post the student chose to make anonymously.
  const isAnonymous = (m) => Object.keys(m).some((k) => /anonym/i.test(k) && m[k] && m[k] !== 'false');

  const isTeacher = (role) => /instructor|teachingassistant|grader|coursebuilder|facilitator/i.test(role || '');

  async function collectFromBlackboard(courseId, discussion, progress) {
    const notes = [];
    const { msgs, failed } = await readMessages(courseId, discussion.id, progress);
    let roster = { people: [], roles: new Map(), who: new Map() };
    try { roster = await readRoster(courseId); } catch (e) { /* handled below */ }
    const plainNotes = [];
    if (!roster.people.length) {
      plainNotes.push('The class list was not available, so classmates\u2019 names may still appear inside the text.');
    }
    const redact = makeRedactor(roster.people.concat(namesOnPage()));

    const kids = new Map();
    msgs.forEach((v, id) => {
      const p = v.parent && msgs.has(v.parent) ? v.parent : null;
      if (!kids.has(p)) kids.set(p, []);
      kids.get(p).push(id);
    });
    const when = (id) => Date.parse(msgs.get(id).m.postDate || msgs.get(id).m.createdDate || msgs.get(id).m.created || '') || 0;
    kids.forEach((a) => a.sort((x, y) => when(x) - when(y)));

    const items = [];
    const done = new Set();
    let posts = 0, replies = 0, changed = 0, empty = 0, unnamed = 0;
    const walk = (parent, prefix) => (kids.get(parent) || []).forEach((id, i) => {
      if (done.has(id)) return;
      done.add(id);
      const num = prefix ? prefix + '.' + (i + 1) : String(i + 1);
      const { m } = msgs.get(id);
      const raw = htmlToText(bodyOf(m));
      const r = redact(raw);
      const name = isAnonymous(m) ? 'Posted anonymously' : roster.who.get(authorOf(m));
      if (!name) unnamed++;
      changed += r.count;
      if (prefix) replies++; else posts++;
      if (!r.text) empty++;
      items.push({
        label: (prefix ? 'Reply ' : 'Post ') + num + (isTeacher(roster.roles.get(authorOf(m))) ? ' (instructor)' : ''),
        text: r.text || '[no text: may be an image, video or attachment]',
        raw: raw || '[no text: may be an image, video or attachment]',
        name: name || 'Name not available',
        depth: num.split('.').length - 1,
      });
      walk(id, num);
    });
    walk(null, '');
    if (failed) notes.push('Blackboard did not return the replies for ' + plural(failed, 'message', 'messages') +
      '. Click Collect text again, and compare with the discussion.');
    if (empty) notes.push(plural(empty, 'entry has', 'entries have') + ' no text to copy (image, video or attachment).');
    return {
      title: discussion.title || 'Discussion', items, changed, notes, plainNotes,
      canName: roster.who.size > 0,
      nameNotes: unnamed ? ['The author could not be identified for ' + plural(unnamed, 'entry', 'entries') +
        '. The student may have left the course.'] : [],
      summary: plural(posts, 'post', 'posts') + ' and ' + plural(replies, 'reply', 'replies'),
    };
  }

  // ---------------------------------------------------- reading from the page

  function isOurs(el) {
    return !!(el.closest && (el.closest('#' + PANEL_ID) || el.closest('#' + BAR_ID)));
  }

  function isHidden(el) {
    const win = el.ownerDocument.defaultView;
    if (!win) return false;
    for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
      const cs = win.getComputedStyle(e);
      if (cs.display === 'none' || cs.visibility === 'hidden') return true;
    }
    return false;
  }

  function roots() {
    const out = [];
    const frames = [];
    (function visit(root) {
      out.push(root);
      root.querySelectorAll('*').forEach((el) => {
        if (el.shadowRoot) visit(el.shadowRoot);
        if (el.tagName === 'IFRAME' || el.tagName === 'FRAME') {
          let doc = null;
          try { doc = el.contentDocument; } catch (e) { doc = null; }
          frames.push(!!(doc && doc.body));
          if (doc && doc.body) visit(doc);
        }
      });
    })(document);
    return { out, frames };
  }

  // Author labels on the page. Used only to know which names to remove.
  function namesOnPage() {
    const found = new Set();
    roots().out.forEach((root) => root.querySelectorAll('bdi,[class*="username" i],[class*="user-name" i],[class*="author" i]')
      .forEach((el) => {
        if (isOurs(el)) return;
        const t = (el.textContent || '').replace(/\s+/g, ' ').trim();
        if (/^\p{Lu}[\p{L}.'\u2019-]*(?:,? \p{Lu}[\p{L}.'\u2019-]*){1,3}$/u.test(t)) found.add(t);
      }));
    return Array.from(found).map((t) => {
      if (t.includes(',')) { const [f, g] = t.split(/,\s*/); return { given: [g], family: f }; }
      const p = t.split(' ');
      return { given: [p.slice(0, -1).join(' ')], family: p[p.length - 1] };
    });
  }

  // Open collapsed replies and load more posts. Never touches "Reply" or "Hide".
  const OPENERS = /^(?:(?:show|view|see|load|expand|open)\b.*\b(?:repl(?:y|ies)|responses?|posts?|comments?|more)\b.*|\d+\s+repl(?:y|ies)|(?:load|show|see|read|view) more)$/i;
  async function openEverything(progress) {
    const clicked = new WeakSet();
    let quiet = 0;
    for (let round = 0; round < 80 && quiet < 3; round++) {
      let acted = 0;
      const { out } = roots();
      const before = out.reduce((n, r) => n + r.querySelectorAll('*').length, 0);
      for (const root of out) {
        for (const b of root.querySelectorAll('button,[role="button"]')) {
          if (clicked.has(b) || isOurs(b) || b.disabled || b.getAttribute('aria-expanded') === 'true') continue;
          const t = (b.textContent || '').replace(/\s+/g, ' ').trim() || b.getAttribute('aria-label') || '';
          if (!OPENERS.test(t) || isHidden(b)) continue;
          clicked.add(b);
          b.click();
          acted++;
        }
        root.querySelectorAll('*').forEach((el) => {
          if (!isOurs(el) && el.scrollHeight > el.clientHeight + 200 && el.clientHeight > 200) el.scrollTop = el.scrollHeight;
        });
      }
      window.scrollTo(0, document.documentElement.scrollHeight);
      await sleep(acted ? 700 : 400);
      const after = roots().out.reduce((n, r) => n + r.querySelectorAll('*').length, 0);
      quiet = acted || after !== before ? 0 : quiet + 1;
      progress();
    }
  }

  const RICH = '.ql-editor,[class*="bb-editor" i],[class*="bbml" i],[class*="rich-text" i],[class*="richtext" i],[class*="message-body" i],[class*="post-body" i]';
  const CHROME = 'script,style,noscript,template,nav,button,select,header,footer,[role="navigation"],[role="toolbar"],[role="menu"],[role="alert"],[role="tooltip"]';

  function textOnPage() {
    const groups = new Map();
    const add = (box, text) => {
      const t = clean(text);
      if (!t) return;
      if (!groups.has(box)) groups.set(box, []);
      groups.get(box).push(t);
    };
    roots().out.forEach((root) => {
      const rich = Array.from(root.querySelectorAll(RICH)).filter((el) =>
        !isOurs(el) && !el.closest(CHROME) && el.getAttribute('contenteditable') !== 'true' &&
        !el.querySelector('[contenteditable="true"]') && !isHidden(el));
      // innermost formatted-text boxes hold one post each
      const boxes = rich.filter((el) => !rich.some((o) => o !== el && el.contains(o)));
      boxes.forEach((el) => add(el, nodeText(el)));
      const inBox = (el) => boxes.some((b) => b.contains(el));
      root.querySelectorAll('p,li,blockquote,pre,textarea,div,span').forEach((el) => {
        if (isOurs(el) || el.closest(CHROME) || inBox(el) || el.closest('[contenteditable="true"]')) return;
        if (el.tagName === 'TEXTAREA') { if (words(el.value) >= 8 && !isHidden(el)) add(el, el.value); return; }
        if (el.parentElement && el.parentElement.closest('p,li,blockquote,pre')) return;
        const para = /^(P|BLOCKQUOTE|PRE)$/.test(el.tagName);
        const li = el.tagName === 'LI';
        if (li && el.querySelector('p,li,div')) return; // a layout list, not a bullet
        let own = '';
        if (!para && !li) el.childNodes.forEach((n) => { if (n.nodeType === 3) own += n.nodeValue + ' '; });
        if (!para && words(li ? el.textContent : own) < (li ? 1 : 8)) return;
        if (isHidden(el)) return;
        let box = el.parentElement || el;
        if (li) {
          box = el.closest('ul,ol').parentElement || el;
          if (!box.querySelector(':scope > p')) return;
        }
        add(box, li ? '- ' + el.textContent : para ? nodeText(el) : own);
      });
    });
    return Array.from(groups.entries())
      .sort((a, b) => (a[0].compareDocumentPosition(b[0]) & 4) ? -1 : 1)
      .map(([, parts]) => parts.join('\n'));
  }

  async function collectFromPage(progress, isDiscussion) {
    if (isDiscussion) await openEverything(progress);
    const redact = makeRedactor(namesOnPage());
    let changed = 0;
    const items = textOnPage().map((t, i) => {
      const r = redact(t);
      changed += r.count;
      return { label: 'Text ' + (i + 1), text: r.text, depth: 0 };
    });
    return {
      title: 'Text from this page', items, changed,
      summary: plural(items.length, 'piece of text', 'pieces of text'),
      notes: [isDiscussion
        ? 'Blackboard\u2019s data was not available, so this was read from the screen. Posts could be missing, and the discussion prompt or other page text may be included. Compare it with the discussion.'
        : 'This does not look like a discussion page, so this is the text showing on the screen.'],
    };
  }

  // -------------------------------------------------------------- the panel

  function mk(tag, css, text) {
    const e = document.createElement(tag);
    if (css) e.style.cssText = css;
    if (text != null) e.textContent = text;
    return e;
  }

  function panel() {
    let p = document.getElementById(PANEL_ID);
    if (!p) {
      p = mk('div', 'position:fixed;top:60px;right:10px;width:min(480px,calc(100vw - 20px));' +
        'box-sizing:border-box;max-height:80vh;overflow:auto;z-index:2147483647;' +
        'background:#fff;color:#111;border:2px solid #333;border-radius:8px;padding:0 12px 12px;' +
        'font:14px/1.45 Arial,sans-serif;text-align:left;user-select:text;-webkit-user-select:text;' +
        'box-shadow:0 4px 18px rgba(0,0,0,.3)');
      p.id = PANEL_ID;
      p.setAttribute('role', 'dialog');
      p.setAttribute('aria-label', 'Collected discussion text');
      // Keep Blackboard from blocking right-click, selecting or copying here.
      ['contextmenu', 'mousedown', 'mouseup', 'selectstart', 'copy', 'keydown'].forEach((ev) =>
        p.addEventListener(ev, (e) => e.stopPropagation()));
      document.body.appendChild(p);
    }
    p.replaceChildren();
    return p;
  }

  const BIG = 'padding:8px 14px;color:#fff;background:#0b6b3a;border:0;border-radius:6px;cursor:pointer;font:bold 14px Arial;';
  const SMALL = 'padding:3px 9px;color:#111;background:#eee;border:1px solid #999;border-radius:5px;cursor:pointer;font:13px Arial;';

  function header(p, title, main) {
    const h = mk('div', 'position:sticky;top:0;background:#fff;display:flex;gap:8px;align-items:center;' +
      'padding:10px 0 8px;border-bottom:1px solid #ccc');
    h.append(mk('b', 'flex:1', title));
    if (main) h.append(main);
    const x = mk('button', SMALL, 'X');
    x.setAttribute('aria-label', 'Close');
    x.onclick = () => p.remove();
    h.append(x);
    p.append(h);
  }

  function selectNode(node) {
    const r = document.createRange();
    r.selectNodeContents(node);
    const s = window.getSelection();
    s.removeAllRanges();
    s.addRange(r);
  }

  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch (e) { /* older way below */ }
    const ta = mk('textarea', 'position:fixed;top:0;left:0;opacity:0');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    ta.remove();
    return ok;
  }

  function copyButton(label, css, text) {
    const b = mk('button', css, label);
    b.onclick = async () => {
      b.textContent = (await copyText(text)) ? 'Copied!' : 'Could not copy';
      setTimeout(() => { b.textContent = label; }, 2500);
    };
    return b;
  }

  function message(title, text) {
    const p = panel();
    header(p, title);
    p.append(mk('div', 'padding-top:10px', text));
  }

  function showResult(res, named) {
    const p = panel();
    const label = (i) => i.label + (named ? ' - ' + i.name : '');
    const text = (i) => (named ? i.raw : i.text);
    const all = (named ? 'CONTAINS STUDENT NAMES - do not share\n' : '') + 'Discussion: ' + res.title + '\n\n' +
      res.items.map((i) => label(i) + '\n' + text(i)).join('\n\n') + '\n';
    header(p, res.summary, res.items.length
      ? copyButton(named ? 'Copy all with names' : 'Copy all without names', BIG + (named ? 'background:#9a3412;' : ''), all) : null);
    if (!res.items.length) {
      p.append(mk('div', 'color:#a00;margin-top:8px', 'Nothing was found. Open a discussion, then click Collect text again.'));
    } else {
      const sw = mk('div', 'display:flex;gap:6px;margin:10px 0 4px');
      sw.setAttribute('role', 'group');
      sw.setAttribute('aria-label', 'Student names');
      [['Without names', false], ['With names', true]].forEach(([t, v]) => {
        const on = v === !!named;
        const b = mk('button', 'flex:1;padding:7px;border-radius:5px;cursor:pointer;font:' + (on ? 'bold ' : '') + '13px Arial;' +
          (on ? 'background:#111;color:#fff;border:1px solid #111' : 'background:#fff;color:#111;border:1px solid #999'), t);
        b.setAttribute('aria-pressed', String(on));
        if (v && !res.canName) { b.disabled = true; b.style.opacity = '.5'; b.style.cursor = 'not-allowed'; }
        b.onclick = () => { if (!on) showResult(res, v); };
        sw.append(b);
      });
      p.append(sw);
      p.append(mk('div', 'margin:8px 0 2px;font-weight:bold', res.title));
      p.append(mk('div', 'color:#444;font-size:13px;margin-bottom:6px', named
        ? 'For matching to grades. This version shows who wrote each entry and leaves the text unchanged. ' +
          'Keep it private. Numbers match the version without names.'
        : 'Author names are left out, and ' + plural(res.changed, 'name or contact detail', 'names or contact details') +
          ' inside the text ' + (res.changed === 1 ? 'was' : 'were') +
          ' replaced. Read it over: some identifying details can remain.'));
    }
    const notes = res.notes.concat((named ? res.nameNotes : res.plainNotes) || []);
    if (res.items.length && !res.canName) {
      notes.push('With names is turned off because Blackboard did not provide the class list or the author of each post.');
    }
    notes.forEach((n) => p.append(mk('div',
      'background:#fff4d6;border:1px solid #d9a400;border-radius:5px;padding:6px 8px;margin:6px 0;font-size:13px', n)));
    res.items.forEach((it) => {
      const box = mk('div', 'border-top:1px solid #ccc;padding:8px 0;margin-left:' + Math.min(it.depth, 4) * 16 + 'px');
      const bar = mk('div', 'display:flex;gap:8px;align-items:center;margin-bottom:4px');
      const body = mk('div', 'white-space:pre-wrap;overflow-wrap:anywhere', text(it));
      const sel = mk('button', SMALL + 'margin-left:auto', 'Select');
      sel.onclick = () => selectNode(body);
      bar.append(mk('b', '', label(it)), mk('span', 'color:#555;font-size:12px;white-space:nowrap', plural(words(text(it)), 'word', 'words')), sel);
      box.append(bar, body);
      p.append(box);
    });
  }

  function choose(choices) {
    return new Promise((resolve) => {
      const p = panel();
      header(p, 'Which discussion?');
      p.append(mk('div', 'padding:8px 0', 'Click the discussion you want to collect.'));
      choices.forEach((d) => {
        const b = mk('button', SMALL + 'display:block;width:100%;text-align:left;margin:4px 0;padding:7px', d.title || 'Untitled');
        b.onclick = () => resolve(d);
        p.append(b);
      });
    });
  }

  let run = 0;
  async function collect() {
    const me = ++run; // a newer click replaces an older one
    const live = () => me === run;
    const say = (t) => { if (live()) message('Collecting...', t); };
    say('Asking Blackboard for the posts and replies. A large discussion can take a minute.');
    const ids = idsFromUrl();
    let res = null;
    try {
      const f = await findDiscussion(ids);
      let d = f.discussion;
      if (!d && f.choices && f.choices.length) { if (!live()) return; d = await choose(f.choices); }
      if (d) res = await collectFromBlackboard(ids.courseId, d, (n) => say('Found ' + n + ' so far...'));
    } catch (e) { res = null; }
    try {
      if (!res) res = await collectFromPage(() => say('Opening replies and reading the page...'), ids.looksLikeDiscussion);
      if (live()) showResult(res);
    } catch (e) {
      if (live()) message('Something went wrong', 'Refresh the page and try again. If it still fails, click Diagnose and send the report.');
    }
  }

  // Page structure and counts only. Never names, titles or student writing.
  async function diagnose() {
    run++;
    message('Checking...', 'This takes a few seconds.');
    const ids = idsFromUrl();
    const out = ['BB Ultra diagnostic v' + VERSION, 'Host: ' + location.host,
      'Path: ' + location.pathname.replace(/_\d+_\d+/g, '_ID_').replace(/\d{3,}/g, 'N'),
      'Browser: ' + navigator.userAgent,
      'Course id in address: ' + (ids.courseId ? 'yes' : 'no') + ' | other ids: ' + ids.others.length];
    const test = async (name, fn) => {
      try { out.push(name + ': ' + await fn()); } catch (e) { out.push(name + ': failed (' + (e.status || e.name) + ')'); }
    };
    if (ids.courseId) {
      let disc = null;
      const base = API + 'courses/' + ids.courseId;
      await test('Discussion list', async () => (await getAll(base + '/discussions?limit=100')).length);
      await test('This discussion', async () => {
        const f = await findDiscussion(ids);
        disc = f.discussion;
        return disc ? 'found' : f.choices ? 'not matched, would ask' : 'not a discussion page';
      });
      if (disc) {
        await test('Messages', async () => {
          const r = await readMessages(ids.courseId, disc.id, () => {});
          const top = Array.from(r.msgs.values()).filter((v) => !r.msgs.has(v.parent)).length;
          const any = r.msgs.values().next().value;
          return top + ' posts, ' + (r.msgs.size - top) + ' replies, ' + r.failed + ' failed' +
            (any ? ' | fields: ' + Object.keys(any.m).join(',') : '');
        });
      }
      await test('Class list', async () => (await readRoster(ids.courseId)).people.length + ' people');
    }
    const { out: rs, frames } = roots();
    out.push('Frames: ' + frames.length + ' (' + frames.filter(Boolean).length + ' readable) | roots: ' + rs.length);
    out.push('Formatted text boxes: ' + rs.reduce((n, r) => n + r.querySelectorAll(RICH).length, 0) +
      ' | name labels: ' + namesOnPage().length + ' | pieces of text on page: ' + textOnPage().length);
    const p = panel();
    const text = out.join('\n');
    header(p, 'Diagnostic report', copyButton('Copy report', BIG, text));
    p.append(mk('div', 'padding:8px 0', 'This contains no names or student writing.'),
      mk('pre', 'white-space:pre-wrap;overflow-wrap:anywhere;font-size:12px;margin:0', text));
  }

  // -------------------------------------------- buttons, bottom left corner

  const bar = mk('div', 'position:fixed;bottom:12px;left:12px;z-index:2147483647;display:flex;gap:6px');
  bar.id = BAR_ID;
  const BTN = 'padding:7px 11px;color:#fff;border:0;border-radius:6px;cursor:pointer;font:13px Arial;';
  const b1 = mk('button', BTN + 'background:#0b6b3a', 'Collect text');
  const b2 = mk('button', BTN + 'background:#555', 'Diagnose');
  b1.onclick = collect;
  b2.onclick = diagnose;
  bar.append(b1, b2);
  const addBar = () => document.body && !bar.isConnected && document.body.appendChild(bar);
  addBar();
  setInterval(addBar, 2000); // Blackboard redraws the page; keep the buttons present
})();
