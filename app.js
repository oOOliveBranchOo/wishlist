var TABS = [
  { k: 'all', label: 'All wishes', c: '#f6d9ea', tint: '#cfdcf5', title: 'All my wishes', sub: 'Most wanted and someday.', f: function (i) { return !i.picked && !i.granted && (!i.sisters || i.both); } },
  { k: 'wanted', label: 'Most wanted', c: '#e99ace', tint: '#f6d9ea', title: 'Most wanted', sub: 'What I would love most right now.', f: function (i) { return !i.picked && !i.granted && (!i.sisters || i.both) && i.when === 'xmas'; } },
  { k: 'later', label: 'Someday', c: '#c3b4e6', tint: '#e2dbf4', title: 'Someday', sub: 'Would love these, but they can wait.', f: function (i) { return !i.picked && !i.granted && (!i.sisters || i.both) && i.when === 'later'; } },
  { k: 'sisters', label: 'Sisters', c: '#7f9fe0', tint: '#d3e2f7', title: 'For my sisters', sub: 'You two know me best.', f: function (i) { return !!i.sisters && !i.granted; } },
  { k: 'granted', label: 'Granted', c: '#8fb8b0', tint: '#d7ebe6', title: 'Granted wishes', sub: 'Only you see this list.', f: function (i) { return !!i.granted; } },
  { k: 'hidden', label: 'Hidden', c: '#9aa3b5', tint: '#e3e6ee', title: 'Hidden', sub: 'Only you see this list.' },
  { k: 'me', label: 'Just me', c: '#d97fc0', tint: '#eadcf0', title: 'Just for me', sub: 'Add or remove things on the list.' }
];
var PRICES = [['any', 'Any price', 0, Infinity], ['a', 'Under $25', 0, 25], ['b', '$25 to $75', 25, 75], ['c', '$75 to $150', 75, 150], ['d', '$150 and up', 150, Infinity]];
var CATS = [['home', 'Home & decor'], ['books', 'Books'], ['stationery', 'Stationery'], ['makeup', 'Makeup'], ['other', 'Other']];
var STORE_KEY = 'wishlist-olivia-v1';
var DOC_PATH = 'wishlists/olivia';

var cat = 'any', tab = 'all', price = 'any', sort = 0, armed = null, opened = null, editing = null;
var ITEMS = [];
var sistersHash = (window.WISHLIST_LOCKS && window.WISHLIST_LOCKS.sisters) || '';
var ownerHash = (window.WISHLIST_LOCKS && window.WISHLIST_LOCKS.owner) || '';
var unlocked = { sisters: false, owner: false };
var cloudDb = null, ignoreSnap = false, saving = false;

function $(id) { return document.getElementById(id); }
function el(t, text, c) { var e = document.createElement(t); if (text) e.textContent = text; if (c) e.className = c; return e; }
function btn(label, fn, c) { var b = el('button', label, c); b.type = 'button'; b.onclick = fn; return b; }
function fill(node, kids) { node.replaceChildren.apply(node, kids); }
function catKey(i) { return i.cat || 'other'; }
function catName(k) { var c = CATS.filter(function (c) { return c[0] === k; })[0]; return c ? c[1] : k; }
function view() { return ITEMS; }
function canEdit() { return unlocked.owner; }
function canSeeSisters() { return unlocked.sisters || unlocked.owner; }
function canSeeHidden() { return unlocked.owner; }
function needsLock(k) {
  if (k === 'sisters') return !canSeeSisters();
  if (k === 'hidden' || k === 'granted' || k === 'me') return !canSeeHidden();
  return false;
}
function copyItem(x) {
  var c = {}; for (var k in x) c[k] = x[k];
  return c;
}

function allCats() {
  var seen = CATS.map(function (c) { return c[0]; }), mine = [];
  view().forEach(function (i) {
    var k = catKey(i);
    if (seen.indexOf(k) < 0) { seen.push(k); mine.push([k, k]); }
  });
  return CATS.slice(0, -1).concat(mine, CATS.slice(-1));
}
function newBox() {
  var show = $('cat').value === '+new';
  $('newwrap').hidden = !show;
  $('newwrap').style.display = show ? '' : 'none';
  $('newcat').required = show;
}
function fillCats() {
  var s = $('cat'), was = s.value;
  s.textContent = '';
  allCats().concat([['+new', '+ New category']]).forEach(function (c) {
    var o = el('option', c[1]); o.value = c[0]; s.appendChild(o);
  });
  if (was) s.value = was;
  if (!s.value) s.value = 'home';
  s.onchange = newBox;
  $('form').onreset = function () { setTimeout(newBox); };
  newBox();
}
function catValue() {
  var v = $('cat').value;
  if (v !== '+new') return v;
  var t = $('newcat').value.trim(), l = t.toLowerCase();
  if (!t) return 'other';
  if (l === 'books' || l === 'stationery') return l === 'stationery' ? 'stationery' : 'books';
  var c = allCats().filter(function (c) { return c[1].toLowerCase() === l; })[0];
  return c ? c[0] : t;
}
function readForm() {
  return {
    cat: catValue(),
    name: $('name').value.trim(),
    price: $('cost').value === '' ? null : +$('cost').value,
    when: $('when').value,
    sisters: $('sisters').checked,
    both: $('sisters').checked && $('both').checked,
    hidden: $('hideitem').checked,
    url: $('url').value.trim(),
    note: $('note').value.trim()
  };
}
function checkForm(i) {
  if (!i.name) return 'Add a name for the item.';
  if (i.url && i.url.indexOf('https://') !== 0) return 'Links need to start with https://';
  return '';
}

function sha256hex(text) {
  return crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)).then(function (buf) {
    return Array.from(new Uint8Array(buf)).map(function (b) { return b.toString(16).padStart(2, '0'); }).join('');
  });
}

function persistLocal() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify({
      items: ITEMS, sistersHash: sistersHash, ownerHash: ownerHash, updatedAt: Date.now()
    }));
  } catch (e) {}
}

function payload() {
  return { items: ITEMS, sistersHash: sistersHash, ownerHash: ownerHash, updatedAt: Date.now() };
}

function applyCloud(data) {
  if (!data || !Array.isArray(data.items)) return;
  ITEMS = data.items;
  if (data.sistersHash) sistersHash = data.sistersHash;
  if (data.ownerHash) ownerHash = data.ownerHash;
  persistLocal();
  render();
}

function publish(items) {
  if (!canEdit()) return;
  ITEMS = items;
  persistLocal();
  render();
  if (!cloudDb) {
    $('msg').textContent = 'Saved on this phone. Cloud sync is not on, so family will not see new items yet.';
    return;
  }
  saving = true;
  ignoreSnap = true;
  $('msg').textContent = 'Saving…';
  $('save').disabled = true;
  cloudDb.doc(DOC_PATH).set(payload()).then(function () {
    $('msg').textContent = 'Saved. Family will see it when they refresh.';
    $('save').disabled = false;
    saving = false;
    setTimeout(function () { ignoreSnap = false; }, 800);
  }, function () {
    $('save').disabled = false;
    saving = false;
    ignoreSnap = false;
    $('msg').textContent = 'Saved on this phone, but the shared list did not update. The cloud rules may still need to be published.';
  });
}

function initCloud() {
  var cfg = window.FIREBASE_CONFIG;
  if (!cfg || !cfg.enabled || typeof firebase === 'undefined') return;
  try {
    firebase.initializeApp(cfg);
    cloudDb = firebase.firestore();
  } catch (e) { return; }
  cloudDb.doc(DOC_PATH).onSnapshot(function (snap) {
    if (ignoreSnap || saving) return;
    if (!snap.exists) {
      if (canEdit()) cloudDb.doc(DOC_PATH).set(payload()).catch(function () {});
      return;
    }
    applyCloud(snap.data());
  }, function () {});
}

function card(i) {
  var c = el('article', '', 'item ' + (i.sisters && (!i.both || tab === 'sisters') ? 's' : i.when === 'later' ? 'l' : 'w'));
  c.appendChild(i.granted ? el('span', 'Granted', 'badge') : i.picked ? el('span', 'Picked', 'badge') : el('span', i.price === null ? 'Price not listed' : '$' + Number(i.price).toLocaleString('en-US', { maximumFractionDigits: 2 }), 'price'));
  var h = el('h3', ''), t = btn(i.name, function () {});
  t.className = 'name';
  h.appendChild(t); c.appendChild(h);
  c.appendChild(el('span', catName(i.cat), 'kind'));
  if (i.note) c.appendChild(el('p', i.note));
  if (i.snote && tab === 'sisters') c.appendChild(el('p', i.snote));
  if (i.sisters && (!i.both || tab === 'sisters')) c.appendChild(el('span', 'Sister pick', 'sis'));
  var f = el('div', '', 'foot');
  if (i.url && i.url.indexOf('https://') === 0) {
    var a = el('a', 'View in store');
    a.href = i.url; a.target = '_blank'; a.rel = 'noopener';
    f.appendChild(a);
  }
  actions(i, f);
  c.appendChild(f);
  function show(on) {
    c.classList.toggle('open', on);
    t.setAttribute('aria-expanded', String(on));
  }
  show(opened === i.id);
  c.setAttribute('data-id', i.id);
  c.onclick = function (e) {
    if (e.target.closest('a,.foot button')) return;
    var on = !c.classList.contains('open');
    Array.prototype.forEach.call(document.querySelectorAll('.item.open .name'), function (n) {
      n.setAttribute('aria-expanded', 'false');
      n.closest('.item').classList.remove('open');
    });
    opened = on ? i.id : null;
    show(on);
    if (on) c.scrollIntoView({ block: 'nearest' });
  };
  return c;
}

function actions(i, f) {
  if (!canEdit()) return;
  f.appendChild(btn(i.granted ? 'Put back on the list' : 'Granted', function () {
    publish(ITEMS.map(function (x) {
      if (x.id !== i.id) return x;
      var c = copyItem(x);
      if (i.granted) delete c.granted; else c.granted = true;
      return c;
    }));
  }));
  f.appendChild(btn(i.hidden ? 'Show again' : 'Hide', function () {
    publish(ITEMS.map(function (x) {
      if (x.id !== i.id) return x;
      var c = copyItem(x);
      if (i.hidden) delete c.hidden; else c.hidden = true;
      return c;
    }));
  }));
  f.appendChild(btn('Edit', function () {
    editing = i.id;
    go('me');
    $('name').value = i.name;
    $('cat').value = catKey(i); newBox();
    $('cost').value = i.price === null ? '' : i.price;
    $('url').value = i.url || '';
    $('when').value = i.when;
    $('sisters').checked = !!i.sisters;
    $('both').checked = !!i.both;
    $('hideitem').checked = !!i.hidden;
    $('note').value = i.note || '';
    $('save').textContent = 'Save changes';
    $('cancel').hidden = false;
    $('name').focus();
  }));
  f.appendChild(btn(armed === i.id ? 'Tap again to remove' : 'Remove', function () {
    if (armed !== i.id) { armed = i.id; render(); return; }
    publish(ITEMS.filter(function (x) { return x.id !== i.id; }));
  }));
}

function render() {
  fillCats();
  var tabs = TABS;
  var t = tabs.filter(function (x) { return x.k === tab; })[0] || tabs[0];
  tab = t.k;
  document.documentElement.style.setProperty('--tint', t.tint);
  $('menubtn').textContent = '\u2630';
  fill($('tabs'), tabs.map(function (x) {
    var b = btn('', function () {
      $('tabs').hidden = true;
      $('menubtn').setAttribute('aria-expanded', 'false');
      go(x.k);
      $('title').scrollIntoView({ block: 'center' });
    });
    b.appendChild(el('b', x.label));
    var sub = el('span', x.sub);
    if (needsLock(x.k)) {
      var mark = el('span', 'Locked', 'lockmark');
      sub.appendChild(document.createTextNode(' '));
      sub.appendChild(mark);
    }
    b.appendChild(sub);
    b.style.setProperty('--c', x.c);
    b.setAttribute('aria-pressed', x.k === tab);
    return b;
  }));
  $('title').textContent = t.title;
  $('sub').textContent = t.sub;
  var locked = needsLock(t.k);
  var me = t.k === 'me';
  $('lock').hidden = !locked;
  $('form').hidden = !me || locked;
  $('list').hidden = me || locked;
  $('filters').hidden = me || locked;
  $('clothesnote').hidden = locked || me || cat !== 'Clothes';
  $('shoesnote').hidden = locked || me || cat !== 'Shoes';
  $('grantedbar').hidden = locked || t.k !== 'granted';
  if (locked) {
    fill($('list'), []);
    $('lockhint').textContent = t.k === 'sisters'
      ? 'Sisters list. Enter the sisters password.'
      : t.k === 'hidden'
        ? 'Hidden list. Enter your password.'
        : t.k === 'granted'
          ? 'Granted wishes. Enter your password.'
          : 'Adding and removing items. Enter your password.';
    return;
  }
  if (me) return;
  function options(s, list, val) {
    fill(s, list.map(function (c) { var o = el('option', c[1]); o.value = c[0]; return o; }));
    s.value = val;
  }
  var cats = [['any', 'All']].concat(allCats());
  if (!cats.some(function (c) { return c[0] === cat; })) cat = 'any';
  options($('price'), PRICES, price);
  options($('catpick'), cats, cat);
  $('price').onchange = function () { price = this.value; render(); };
  $('catpick').onchange = function () { cat = this.value; render(); };
  var r = PRICES.filter(function (p) { return p[0] === price; })[0];
  var shown = view().filter(function (i) {
    return (t.k === 'hidden' ? !!i.hidden && !i.granted : t.k === 'granted' ? !!i.granted : !i.hidden && t.f(i))
      && (cat === 'any' || catKey(i) === cat)
      && (price === 'any' || (i.price !== null && i.price >= r[2] && i.price < r[3]));
  });
  if (sort) shown.sort(function (a, b) { return sort * ((a.price || 0) - (b.price || 0)); });
  var grantedCount = view().filter(function (i) { return !!i.granted; }).length;
  $('cleagranted').hidden = t.k !== 'granted' || !grantedCount;
  $('cleagranted').textContent = armed === 'granted-all' ? 'Tap again to delete granted wishes' : 'Delete granted wishes';
  var grid = el('div', '', 'grid');
  shown.forEach(function (i) { grid.appendChild(card(i)); });
  fill($('list'), shown.length ? [el('p', 'Tap a box to see more.', 'msg tip'), grid] : [el('p', t.k === 'granted' ? 'No granted wishes yet. Open a wish and tap Granted after you receive it.' : 'No wishes here yet.', 'msg')]);
}

function go(k) {
  cat = 'any'; tab = k; armed = null;
  $('msg').textContent = '';
  $('pwmsg').textContent = '';
  try { history.replaceState(null, '', '#' + k); } catch (e) {}
  render();
}

$('sort').onchange = function (e) { sort = +e.target.value; render(); };
$('cleagranted').onclick = function () {
  if (!canEdit()) return;
  if (armed !== 'granted-all') { armed = 'granted-all'; render(); return; }
  armed = null;
  publish(ITEMS.filter(function (x) { return !x.granted; }));
};
$('menubtn').onclick = function () {
  var o = $('tabs').hidden;
  $('tabs').hidden = !o;
  this.setAttribute('aria-expanded', String(o));
};
$('lock').onsubmit = function (e) {
  e.preventDefault();
  var typed = $('pw').value;
  $('pw').value = '';
  sha256hex(typed).then(function (hex) {
    if (tab === 'sisters' && (hex === sistersHash || hex === ownerHash)) {
      unlocked.sisters = true;
      if (hex === ownerHash) unlocked.owner = true;
      try { sessionStorage.setItem('wl-sisters', '1'); if (unlocked.owner) sessionStorage.setItem('wl-owner', '1'); } catch (err) {}
      $('pwmsg').textContent = '';
      render();
      return;
    }
    if ((tab === 'hidden' || tab === 'granted' || tab === 'me') && hex === ownerHash) {
      unlocked.owner = true;
      unlocked.sisters = true;
      try { sessionStorage.setItem('wl-owner', '1'); sessionStorage.setItem('wl-sisters', '1'); } catch (err) {}
      $('pwmsg').textContent = '';
      render();
      return;
    }
    $('pwmsg').textContent = 'That password did not match.';
  });
};
$('relock').onclick = function () {
  unlocked.owner = false;
  unlocked.sisters = false;
  try { sessionStorage.removeItem('wl-owner'); sessionStorage.removeItem('wl-sisters'); } catch (e) {}
  go('all');
};
$('form').onsubmit = function (e) {
  e.preventDefault();
  if (!canEdit()) return;
  var i = readForm(), bad = checkForm(i);
  if (bad) { $('msg').textContent = bad; return; }
  i.id = editing || Date.now().toString(36);
  if (!i.hidden) delete i.hidden;
  if (!i.sisters) { delete i.sisters; delete i.both; }
  if (!i.both) delete i.both;
  publish(editing ? ITEMS.map(function (x) {
    if (x.id !== editing) return x;
    if (x.snote && i.sisters) i.snote = x.snote;
    if (x.granted) i.granted = true;
    if (x.picked) i.picked = true;
    return i;
  }) : ITEMS.concat([i]));
  editing = null;
  $('form').reset();
  $('hideitem').checked = false;
  $('save').textContent = 'Add item';
  $('cancel').hidden = true;
};
$('cancel').onclick = function () {
  editing = null;
  $('form').reset();
  $('save').textContent = 'Add item';
  $('cancel').hidden = true;
};
$('savepw').onclick = function () {
  if (!canEdit()) return;
  var s = $('newsisters').value, o = $('newowner').value;
  if (!s && !o) { $('msg').textContent = 'Type a new password first.'; return; }
  Promise.all([s ? sha256hex(s) : Promise.resolve(null), o ? sha256hex(o) : Promise.resolve(null)]).then(function (hashes) {
    if (hashes[0]) sistersHash = hashes[0];
    if (hashes[1]) ownerHash = hashes[1];
    $('newsisters').value = '';
    $('newowner').value = '';
    persistLocal();
    publish(ITEMS);
    $('msg').textContent = 'Passwords updated. Tell your sisters the new one if you changed theirs.';
  });
};

function restoreUnlock() {
  try {
    if (sessionStorage.getItem('wl-owner') === '1') { unlocked.owner = true; unlocked.sisters = true; }
    else if (sessionStorage.getItem('wl-sisters') === '1') unlocked.sisters = true;
  } catch (e) {}
}

function hideInstallIfStandalone() {
  var stand = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone;
  if (stand) $('install').hidden = true;
}

function loadLocal() {
  ITEMS = Array.isArray(window.SEED_ITEMS) ? window.SEED_ITEMS.slice() : [];
  try {
    var loc = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
    if (loc && Array.isArray(loc.items) && loc.items.length) {
      ITEMS = loc.items;
      if (loc.sistersHash) sistersHash = loc.sistersHash;
      if (loc.ownerHash) ownerHash = loc.ownerHash;
    }
  } catch (e) {}
}

tab = (location.hash.slice(1) || 'all');
restoreUnlock();
loadLocal();
hideInstallIfStandalone();
render();
initCloud();
addEventListener('hashchange', function () {
  var k = location.hash.slice(1) || 'all';
  if (k !== tab) go(k);
});

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js?v=1').catch(function () {});
}
