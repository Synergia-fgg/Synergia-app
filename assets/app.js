/* Synergia — mobile web app (άρθρα, θεματικές, podcast, εκδηλώσεις) */
(function () {
  'use strict';

  var CFG = {
    wp: 'https://www.synergia.org.gr/wp-json/wp/v2',
    site: 'https://www.synergia.org.gr',
    api: 'https://script.google.com/macros/s/AKfycbyVbJzL0K4KPd4Kt_VZ7Pc7kpHFu049DPBbntJkvrkbkDUu1NtcQGKxDLPN49fRovS9iA/exec?api=1',
    ytChannel: 'UCgaaNPs2ithODwuE4OogWag',
    onesignal: '0be06f8b-9d29-43c3-acc4-5ff7548d2b5c',
    perPage: 20,
    batch: 10,
    formPage: 'https://synergia-fgg.github.io/Synergia-app/eggrafi/index.html',
    stats: 'https://script.google.com/macros/s/AKfycbyw-ugudsXp92z_yS3NGfH0qUeSkeaCyBjtcahJ_dna4Ht5XneUK_FzYp0tKDd3Qljh2w/exec'
  };
  var UNCAT = 1;

  /* ================= helpers ================= */
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var parser = new DOMParser();
  function decode(html) { return (parser.parseFromString('<!doctype html><body>' + (html || ''), 'text/html').body.textContent || '').trim(); }
  function fold(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ς/g, 'σ'); }
  function store(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* γεμάτο / ιδιωτική περιήγηση */ } }
  function load(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
  var dfLong = new Intl.DateTimeFormat('el-GR', { day: 'numeric', month: 'long', year: 'numeric' });
  var dfShort = new Intl.DateTimeFormat('el-GR', { day: 'numeric', month: 'short' });
  function dLong(d) { try { return dfLong.format(new Date(d)); } catch (e) { return ''; } }
  function dShort(d) {
    try {
      var x = new Date(d), s = dfShort.format(x).replace('.', '');
      if (x.getFullYear() !== new Date().getFullYear()) s += ' ' + x.getFullYear();
      return s;
    } catch (e) { return ''; }
  }
  function toast(msg) {
    var t = $('#toast'); t.textContent = msg; t.classList.add('on');
    clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove('on'); }, 2400);
  }
  function variant(id) { return 'v' + (Math.abs(Number(id) || 0) % 5); }
  function sameFile(a, b) {
    var base = function (u) {
      return String(u || '').split('?')[0].split('/').pop().replace(/-\d+x\d+(?=\.\w+$)/, '').replace(/-scaled(?=\.\w+$)/, '').replace(/\.\w+$/, '').toLowerCase();
    };
    return !!a && !!b && base(a) === base(b);
  }
  function bestFromSrcset(img, target) {
    var src = img.getAttribute('src') || img.getAttribute('data-src') || '';
    var set = img.getAttribute('srcset') || img.getAttribute('data-srcset') || '';
    if (!set) return src;
    var best = null;
    set.split(',').forEach(function (part) {
      var p = part.trim().split(/\s+/), w = parseInt(p[1], 10) || 0;
      if (!p[0]) return;
      if (!best || (w >= target && (best.w < target || w < best.w)) || (best.w < target && w > best.w)) best = { u: p[0], w: w };
    });
    return best ? best.u : src;
  }
  function isIcon(x) {
    var w = Number(x.getAttribute('width')) || 0, u = x.getAttribute('src') || '';
    return (w && w <= 100) || /pdf[^/]*\.(png|jpe?g|svg|gif|webp)$|icon|logo|emoji/i.test(u);
  }
  function isPhoto(x) { return !isIcon(x) && !/^data:/.test(x.getAttribute('src') || ''); }
  function imgTag(url, cls, alt) {
    if (!url) return '';
    return '<img src="' + esc(url) + '" alt="' + esc(alt || '') + '" loading="lazy" decoding="async"' +
      (cls ? ' class="' + cls + '"' : '') + ' onerror="this.classList.add(\'fail\')">';
  }


  /* ================= state ================= */
  var S = {
    posts: [], byId: {}, cats: [], catById: {}, overrides: {},
    done: false, loading: false, page: 0, error: false,
    feed: fixLinks(load('syn_feed')) || null, feedTried: false,
    route: null, scroll: {}, homeCat: 0, deferredInstall: null
  };

  /* ================= θέμα (dark mode) ================= */
  function isDark() { return document.documentElement.getAttribute('data-theme') === 'dark'; }
  function setTheme(t) {
    document.documentElement.setAttribute('data-theme', t);
    var m = document.querySelector('meta[name=theme-color]'); if (m) m.setAttribute('content', t === 'dark' ? '#061529' : '#071d36');
    Array.prototype.forEach.call(document.querySelectorAll('[data-act=theme] use'), function (u) { u.setAttribute('href', t === 'dark' ? '#i-sun' : '#i-moon'); });
  }
  if (window.matchMedia) {
    var mq = matchMedia('(prefers-color-scheme: dark)');
    var onSys = function () { if (!load('syn_theme')) setTheme(mq.matches ? 'dark' : 'light'); };
    if (mq.addEventListener) mq.addEventListener('change', onSys); else if (mq.addListener) mq.addListener(onSys);
  }

  /* ================= saved ================= */
  var saved = load('syn_saved') || []; // [{id,t,at}]
  function isSaved(id) { return saved.some(function (x) { return x.id === id; }); }
  function toggleSaved(p) {
    if (isSaved(p.id)) { saved = saved.filter(function (x) { return x.id !== p.id; }); store('syn_saved', saved); toast('Αφαιρέθηκε από τα αποθηκευμένα'); }
    else {
      saved.unshift({ id: p.id, at: Date.now(), snap: { id: p.id, date: p.date, link: p.link, title: { rendered: esc(p.title) }, excerpt: { rendered: '' }, content: { rendered: p.html }, categories: p.categories,
        _embedded: p.img ? { 'wp:featuredmedia': [{ source_url: p.img.full, media_details: { sizes: { medium: { source_url: p.img.thumb } } } }] } : {} } });
      var ok = false;
      while (!ok && saved.length) { try { localStorage.setItem('syn_saved', JSON.stringify(saved)); ok = true; } catch (e) { saved.pop(); } }
      toast('Αποθηκεύτηκε — θα το βρεις στα «Αποθηκευμένα»');
    }
    badge();
    return isSaved(p.id);
  }
  function badge() {
    var b = document.querySelector('.hbadge');
    if (b) { if (saved.length) b.textContent = saved.length; else b.remove(); }
  }

  /* ================= categories / auto-classification ================= */
  var RULES = [
    { re: /^ενεργ|κλιματ/, w: 1, k: ['ενεργει', 'κλιματ', ' απε ', 'υδρογον', 'φυσικο αεριο', 'ηλεκτρικ', 'εκπομπ', 'πρασιν', 'ανανεωσιμ', 'απανθρακ', 'βιωσιμ', 'ενεργειακ'] },
    { re: /εξωτερ/, w: 1, k: ['εξωτερικ', 'ευρωπαικη ενωση', ' εε ', 'ευρωπ', 'νατο', 'τουρκ', 'κινα', 'ρωσι', 'ουκραν', 'διπλωματ', 'αμυν', 'ασφαλει', 'γεωπολιτ', 'καναδ', 'μεση ανατολ', 'ισραηλ', 'κυπρ', 'διεθν', 'ηπιας ισχυ', ' ηπα', 'τραμπ', 'αμερικ'] },
    { re: /^ηπα$/, w: 1.2, k: [' ηπα', 'τραμπ', 'αμερικ', 'ουασινγκτ', 'λευκο οικο'] },
    { re: /θεσμ/, w: 1, k: ['θεσμ', 'συνταγμ', 'δικαιοσυν', 'αυτοδιοικ', 'δημοσια διοικ', 'κρατοσ δικαιου', 'βουλη', 'διαφαν', 'διαφθορ', 'μεταρρυθμ', 'διακυβερν', 'δημοσιο τομεα'] },
    { re: /δημογρ|οικογ/, w: 1.2, k: ['δημογραφ', 'γεννησ', 'οικογεν', 'γηρανσ', 'υπογεννητ', 'γονε', 'παιδι'] },
    { re: /οικονομ/, w: 1, k: ['οικονομ', 'αναπτυξ', 'φορολ', 'επενδυ', ' αεπ', 'πληθωρισ', 'χρεοσ', 'τραπεζ', 'μισθ', 'προυπολογ', 'εξαγωγ', 'ανεργ', 'παραγωγικ', 'ευημερι', 'κοινωνικη προστασ'] },
    { re: /^τεχνολ/, w: 1, k: ['τεχνολογ', 'ψηφιακ', 'τεχνητη νοημοσυνη', ' ai ', 'καινοτομ', 'δεδομεν', 'ψηφιοποι', 'startup', 'πλατφορμ'] },
    { re: /^πολιτικ/, w: 0.4, k: ['πολιτικ', 'κομμα', 'κυβερνησ', 'εκλογ', 'δημοκρατ'] }
  ];
  function classify(p) {
    if (S.overrides[p.id] && S.catById[S.overrides[p.id]]) return S.overrides[p.id];
    var title = ' ' + fold(p.title) + ' ', rest = ' ' + fold(p.excerpt + ' ' + p.text.slice(0, 2500)) + ' ';
    var best = 0, bestScore = 0;
    S.cats.forEach(function (c) {
      var rule = null, n = fold(c.name);
      for (var i = 0; i < RULES.length; i++) if (RULES[i].re.test(n)) { rule = RULES[i]; break; }
      if (!rule) return;
      var sc = 0;
      rule.k.forEach(function (k) {
        if (title.indexOf(k) >= 0) sc += 3;
        var idx = -1, cnt = 0;
        while ((idx = rest.indexOf(k, idx + 1)) >= 0 && cnt < 6) cnt++;
        sc += cnt * 0.5;
      });
      sc *= rule.w;
      if (sc > bestScore) { bestScore = sc; best = c.id; }
    });
    return bestScore >= 1.5 ? best : 0;
  }
  function realCats(p) {
    var out = [];
    (p.categories || []).forEach(function (id) {
      id = S.alias[id] || id;
      if (id !== UNCAT && S.catById[id] && out.indexOf(id) < 0) out.push(id);
    });
    return out;
  }
  function primaryCat(p) {
    var real = realCats(p);
    if (real.length) return { id: real[0], auto: false };
    var c = classify(p);
    return { id: c, auto: !!c };
  }
  /* χρόνος ανάγνωσης: κείμενο + λέξεις των PDF (data/pdfwords.json: {postId: λέξεις}) */
  S.pdfWords = load('syn_pdfwords') || {};
  fetch('data/pdfwords.json', { cache: 'no-cache' }).then(function (r) { return r.json(); }).then(function (j) { if (j) { S.pdfWords = j; store('syn_pdfwords', j); } }).catch(function () {});
  function readMins(p) { var w = Number(S.pdfWords[p.id]) || 0; return w ? Math.max(1, Math.round((p.words || p.mins * 200) / 200 + w / 200)) : p.mins; }
  function isPB(p) { return /policy\s*brief/i.test(p.title + ' ' + p.excerpt + ' ' + p.text.slice(0, 400)); }
  function inCat(p, id) { return id === 'pb' ? isPB(p) : postCats(p).indexOf(id) >= 0; }
  function catsText(p) {
    var ids = postCats(p);
    if (p.cat && ids.indexOf(p.cat) > 0) { ids = ids.filter(function (x) { return x !== p.cat; }); ids.unshift(p.cat); }
    return ids.map(function (id) { return esc(catName(id)); }).filter(Boolean).join(' · ');
  }
  function catName(id) { return S.catById[id] ? S.catById[id].name : ''; }
  function postCats(p) {
    var real = realCats(p);
    if (!real.length && p.cat) real = [p.cat];
    return real;
  }

  /* ================= posts ================= */
  // Ο συγγραφέας γράφεται μέσα στο κείμενο, π.χ. «Άρθρο του Γιώργου Φραγκιαδάκη» (ο λογαριασμός WordPress είναι του διαχειριστή)
  var NAMEW = "[Α-ΩΆΈΉΊΌΎΏΪΫA-Z][Α-Ωα-ωά-ώΆΈΉΊΌΎΏΐΰϊϋΪΫA-Za-z'’-]+";
  var BYLINE_RES = [
    new RegExp('(?:Άρθρο|ΆΡΘΡΟ|Αρθρο|Κείμενο|Γράφει|Συνέντευξη|Ανάλυση|Σχόλιο)\\s+(?:του|της|των|ο|η)\\s+(' + NAMEW + '(?:\\s+(?:και\\s+)?' + NAMEW + '){1,4})'),
    new RegExp('^\\s*(?:Του|Της)\\s+(' + NAMEW + '(?:\\s+' + NAMEW + '){1,3})')
  ];
  // Γενική → ονομαστική (π.χ. «του Γιώργου Φραγκιαδάκη» → «Γιώργος Φραγκιαδάκης»)
  var AUTHOR_FIX = {};
  function toNominative(name, art) {
    if (AUTHOR_FIX[name]) return AUTHOR_FIX[name];
    if (art === 'των') return name;
    return name.split(/\s+/).map(function (w, i) {
      if (w.indexOf('-') > 0) return w.split('-').map(function (x) { return toNominative(x, art); }).join('-');
      if (w === 'και') return w;
      if (art !== 'της' && /έ$/.test(w)) return w + 'ς';                // Μενεξέ → Μενεξές
      if (art === 'της') return /(ας|άς|ης|ής|ώς|ούς)$/.test(w) ? w.slice(0, -1) : w; // Λιλής → Λιλή, Αθηνάς → Αθηνά // Ηρώς → Ηρώ // Ευδοκίας → Ευδοκία, Ελένης → Ελένη· Μπακάλου μένει
      if (/(η|ή)$/.test(w)) return w + 'ς';                              // Φραγκιαδάκη → Φραγκιαδάκης, Παναγιώτη → Παναγιώτης
      if (/(α|ά)$/.test(w)) return w + 'ς';                              // Μπαλτά → Μπαλτάς, Λουκά → Λουκάς
      if (/(έα|εα)$/.test(w)) return w + 'ς';
      if (/ου$/.test(w)) {
        if (i === 0) return w.replace(/ου$/, 'ος');                       // Γιώργου → Γιώργος, Νίκου → Νίκος
        if (/(άκου|ακου|πουλου|πούλου|ούλου|ουλου)$/.test(w)) return w.replace(/ου$/, 'ος'); // Λαμπρινάκου → Λαμπρινάκος
        return w;                                                         // Οικονόμου, Γεωργίου, Νικολάου μένουν ίδια
      }
      return w;
    }).join(' ');
  }
  // «Πρώτη δημοσίευση στην έντυπη έκδοση … «Ελεύθερος Τύπος», στις 20/11/2026.» από το excerpt
  function pubNote(ex) {
    ex = String(ex || '').replace(/\s+/g, ' ').trim();
    var m = /((?:Πρώτη|Αρχική) δημοσίευση|Δημοσιεύθηκε|Δημοσιεύτηκε|Αναδημοσίευση)[\s\S]*$/.exec(ex);
    var n = m ? m[0] : '';
    if (!n && ex && ex.length < 160 && !/^(Άρθρο|Αρθρο|Του|Της)\s/.test(ex)) n = ex; // π.χ. «Policy brief της ομάδας…»
    n = n.replace(/\s*(…|\.\.\.)$/, '').trim();
    if (n && !/[.!»]$/.test(n)) n += '.';
    return n;
  }
  function findByline(t) {
    for (var i = 0; i < BYLINE_RES.length; i++) {
      var m = BYLINE_RES[i].exec(t || '');
      if (m) {
        var art = (m[0].match(/(?:^|\s)(του|της|των)\s/i) || [, , 'του'])[1] || 'του'; art = art.toLowerCase();
        var name = m[1];
        while (/\s(Πρώτη|Η|Ο|Το|Οι|Τα|Στην|Στο|Στη|Με|Σε|Για|Από|Και|Δημοσιεύθηκε|Δημοσιεύτηκε)$/.test(name)) name = name.replace(/\s+\S+$/, '');
        name = name.replace(/\s+και$/, '').trim();
        while (name.split(' ').length > 2 && name.split(' ').pop().length <= 3) name = name.replace(/\s+\S+$/, ''); // «Υπ.» κλπ
        var nom = toNominative(name, art);
        // δεύτερος συγγραφέας: «… και του Ορέστη Ομράν»
        var rest = t.slice(m.index + m[0].length);
        var m2 = new RegExp('^\\s*\\.?\\s*και\\s+(του|της)\\s+(' + NAMEW + '(?:\\s+' + NAMEW + '){1,2})').exec(rest);
        if (m2) {
          var n2 = m2[2];
          while (/\s(Πρώτη|Η|Ο|Το)$/.test(n2)) n2 = n2.replace(/\s+\S+$/, '');
          return { name: nom + ' & ' + toNominative(n2, m2[1].toLowerCase()), raw: name };
        }
        return { name: nom, raw: name };
      }
    }
    return null;
  }
  function normPost(raw) {
    var emb = raw._embedded || {};
    var title = decode(raw.title && raw.title.rendered);
    var html = (raw.content && raw.content.rendered) || '';
    var doc = parser.parseFromString('<!doctype html><body>' + html, 'text/html');
    var inl = Array.prototype.slice.call(doc.querySelectorAll('img'));
    var img = null;
    var fm = emb['wp:featuredmedia'] && emb['wp:featuredmedia'][0];
    if (fm && fm.source_url && !fm.code) {
      var sz = (fm.media_details && fm.media_details.sizes) || {};
      var pick = function (names) { for (var i = 0; i < names.length; i++) if (sz[names[i]] && sz[names[i]].source_url) return sz[names[i]].source_url; return fm.source_url; };
      img = { full: pick(['large', 'medium_large', '1536x1536', 'full']), thumb: pick(['medium', 'medium_large', 'large']), alt: fm.alt_text || '' };
    } else {
      var photos = inl.filter(isPhoto);
      var big = photos[0];
      if (big) {
        img = { full: bestFromSrcset(big, 900), thumb: bestFromSrcset(big, 320), alt: big.getAttribute('alt') || '' };
        // δύο φωτογραφίες μαζί (π.χ. δύο συγγραφείς) → μπαίνουν και οι δύο, αριστερά-δεξιά
        var nx = photos[1];
        if (nx && nx.parentNode === big.parentNode) img.pair = { full: bestFromSrcset(nx, 900), thumb: bestFromSrcset(nx, 320) };
      }
    }
    Array.prototype.forEach.call(doc.body.querySelectorAll('p,h1,h2,h3,h4,h5,h6,li,div,br,figure,blockquote,td'), function (e) { e.appendChild(doc.createTextNode('\n')); });
    var text = (doc.body.textContent || '').replace(/[ \t\u00a0]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
    var words = text ? text.split(/\s+/).length : 0;
    var excerpt = decode(raw.excerpt && raw.excerpt.rendered).replace(/\s*\[(…|&hellip;|\.\.\.)\]\s*$/, '…');
    var p = {
      id: raw.id, date: raw.date, link: raw.link, title: title, excerpt: excerpt, html: html,
      categories: raw.categories || [], img: img, text: text, mins: Math.max(1, Math.round(words / 200)), words: words,
      author: findByline(excerpt + '\n' + text.slice(0, 600)) || findByline(text.slice(-700)),
      pubNote: pubNote(excerpt)
    };
    /* ημερομηνία πρώτης δημοσίευσης (π.χ. «Ελεύθερος Τύπος … στις 04/12/2026») αντί για την ημερομηνία ανεβάσματος */
    p.upDate = raw.date;
    var pd = /(\d{1,2})\s*[\/.\-]\s*(\d{1,2})\s*[\/.\-]\s*(\d{4})/.exec(p.pubNote || '');
    if (pd) {
      var dd = +pd[1], mm = +pd[2], yy = +pd[3];
      if (dd >= 1 && dd <= 31 && mm >= 1 && mm <= 12 && yy > 2000) p.date = yy + '-' + ('0' + mm).slice(-2) + '-' + ('0' + dd).slice(-2) + 'T12:00:00';
    }
    p.key = fold(p.title + ' ' + p.excerpt + ' ' + p.text);
    return p;
  }
  function classifyAll() {
    S.posts.forEach(function (p) { var c = primaryCat(p); p.cat = c.id; p.auto = c.auto; });
  }
  function addPosts(list, reset) {
    if (reset) { S.posts = []; S.byId = {}; }
    list.forEach(function (raw) {
      if (S.byId[raw.id]) return;
      var p = normPost(raw); S.byId[p.id] = p; S.posts.push(p);
    });
    S.posts.sort(function (a, b) { return new Date(b.upDate || b.date) - new Date(a.upDate || a.date); });
    classifyAll();
  }
  function fetchJSON(url) {
    return fetch(url, { credentials: 'omit' }).then(function (r) {
      if (!r.ok) { var e = new Error('HTTP ' + r.status); e.status = r.status; throw e; }
      return r.json().then(function (j) { return { json: j, total: Number(r.headers.get('X-WP-TotalPages')) || 0 }; });
    });
  }
  function postsUrl(page) {
    return CFG.wp + '/posts?per_page=' + CFG.perPage + '&page=' + page + '&_embed=author,wp:featuredmedia';
  }
  var cacheRaw = [];
  function loadAllPosts(fresh) {
    if (S.loading) return;
    S.loading = true; S.error = false;
    var collected = [], page = 1;
    var hadCache = S.posts.length > 0;
    function step() {
      return fetchJSON(postsUrl(page)).then(function (res) {
        var list = Array.isArray(res.json) ? res.json : [];
        collected = collected.concat(list);
        if (!hadCache) { addPosts(list); onData(); }
        var last = list.length < CFG.perPage || (res.total && page >= res.total);
        if (last) return finish();
        page++; return step();
      }).catch(function (err) {
        if (err.status === 400 && collected.length) return finish();
        S.loading = false; S.error = !S.posts.length; S.done = true; onData();
        if (!navigator.onLine) toast('Εκτός σύνδεσης — βλέπεις τα αποθηκευμένα άρθρα');
      });
    }
    function finish() {
      S.loading = false; S.done = true;
      if (hadCache) { addPosts(collected, true); onData(true); } else onData();
      cacheRaw = collected;
      saveCache();
    }
    step();
  }
  function slim(raw) {
    var e = raw._embedded || {}, fm = e['wp:featuredmedia'] && e['wp:featuredmedia'][0];
    return {
      id: raw.id, date: raw.date, link: raw.link, title: raw.title, excerpt: raw.excerpt, content: raw.content,
      categories: raw.categories,
      _embedded: {
        author: e.author ? [{ name: e.author[0] && e.author[0].name }] : undefined,
        'wp:featuredmedia': fm && !fm.code ? [{ source_url: fm.source_url, alt_text: fm.alt_text, media_details: { sizes: fm.media_details && fm.media_details.sizes } }] : undefined
      }
    };
  }
  function saveCache() {
    var data = cacheRaw.map(slim);
    for (var n = data.length; n > 0; n = Math.floor(n * 0.7)) {
      try { localStorage.setItem('syn_posts', JSON.stringify(data.slice(0, n))); return; } catch (e) { /* μικραίνουμε */ }
    }
  }
  function loadCats() {
    var cached = load('syn_cats');
    if (cached) setCats(cached);
    return fetchJSON(CFG.wp + '/categories?per_page=100&hide_empty=true&_fields=id,name,count,parent')
      .then(function (res) { var c = (res.json || []).filter(function (x) { return x.id !== UNCAT; }); setCats(c); store('syn_cats', c); })
      .catch(function () { /* μένουν οι αποθηκευμένες */ });
  }
  // Θεματικές που ενσωματώνονται σε άλλη (ΗΠΑ → Εξωτερική Πολιτική & Ασφάλεια)
  var MERGE = [{ from: /^ηπα$/, to: /εξωτερ/ }];
  S.alias = {};
  function setCats(list) {
    var all = list.map(function (c) { return { id: c.id, name: decode(c.name), count: c.count }; });
    S.alias = {};
    MERGE.forEach(function (rule) {
      var to = all.filter(function (c) { return rule.to.test(fold(c.name)); })[0];
      if (!to) return;
      all.forEach(function (c) { if (c !== to && rule.from.test(fold(c.name))) { S.alias[c.id] = to.id; to.count += c.count; } });
    });
    S.cats = all.filter(function (c) { return !S.alias[c.id]; })
      .sort(function (a, b) { return b.count - a.count; });
    S.catById = {}; S.cats.forEach(function (c) { S.catById[c.id] = c; });
    if (S.posts.length) classifyAll();
  }
  function loadOverrides() {
    return fetch('data/category-map.json', { cache: 'no-cache' }).then(function (r) { return r.json(); })
      .then(function (j) { S.overrides = j || {}; }).catch(function () {})
      .then(function () { return fetch('data/focal.json', { cache: 'no-cache' }).then(function (r) { return r.json(); }).then(function (j) { S.focal = j || {}; store('syn_focal', S.focal); }).catch(function () {}); })
      .then(function () { return fetch('data/authors.json', { cache: 'no-cache' }).then(function (r) { return r.json(); }); })
      .then(function (j) {
        if (!j) return;
        for (var k in j) AUTHOR_FIX[k] = j[k];
        S.posts.forEach(function (p) { if (p.author && j[p.author.raw]) p.author.name = j[p.author.raw]; });
      }).catch(function () {});
  }
  function catCount(id) { return S.posts.filter(function (p) { return postCats(p).indexOf(id) >= 0; }).length; }

  /* ================= feed (events + podcast) ================= */
  /* παλιά links φορμών (σελίδα του Apps Script, που δεν ανοίγει σωστά στο iPhone) → σελίδα εγγραφής στο GitHub */
  function fixLinks(j) {
    if (!j) return j;
    function fx(e) {
      var m = e && e.link && String(e.link).match(/^https:\/\/script\.google\.com\/macros\/s\/[^\/?#]+\/exec\?(?:[^#]*&)?f=([a-z0-9]{4,16})/i);
      if (m) e.link = CFG.formPage + '?f=' + m[1].toLowerCase();
    }
    (j.events || []).forEach(fx); (j.calendar || []).forEach(fx);
    return j;
  }
  var feedPromise = null;
  var feedAt = 0;
  function loadFeed(force) {
    if (force && feedPromise && Date.now() - feedAt > 60000) feedPromise = null;
    if (feedPromise) return feedPromise;
    feedAt = Date.now();
    feedPromise = fetch(CFG.api, { credentials: 'omit' })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (j) {
        if (!j || !j.ok) throw new Error('bad');
        fixLinks(j);
        var a = JSON.stringify({ e: j.events, c: j.calendar, p: j.podcast }), b = S.feed ? JSON.stringify({ e: S.feed.events, c: S.feed.calendar, p: S.feed.podcast }) : '';
        S.feed = j; store('syn_feed', j); return a !== b;
      })
      .catch(function () { return !S.feedTried; })
      .then(function (changed) { var first = !S.feedTried; S.feedTried = true; if ((changed || first) && S.route && /^(home|podcast|events|calendar)$/.test(S.route.name)) rerenderSoft(); });
    return feedPromise;
  }
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') loadFeed(true); });
  window.addEventListener('hashchange', function () { if (/^#\/(events|calendar|podcast)?$/.test(location.hash) || location.hash === '') loadFeed(true); });
  function upcomingEvents() {
    var today = new Date(); today.setHours(0, 0, 0, 0);
    return ((S.feed && S.feed.events) || []).filter(function (e) {
      if (!e.date) return true;
      return new Date(e.date + 'T23:59:59') >= today;
    });
  }
  function episodes() { return (S.feed && S.feed.podcast) || []; }

  /* ================= mini player =================
   * Ένας player για όλη την εφαρμογή: το επεισόδιο συνεχίζει όσο διαβάζεις άρθρα ή αλλάζεις καρτέλα.
   * Στη σελίδα του podcast φαίνεται μεγάλος πάνω· αλλού μικρός, πάνω από την κάτω μπάρα.
   * Το iframe του YouTube δεν μετακινείται ποτέ στο DOM (θα ξαναφόρτωνε): αλλάζει μόνο το μέγεθός του. */
  var MP = { id: null, el: null, frame: null, state: -1, ready: false };
  var YT_ORIGIN = 'https://www.youtube-nocookie.com';
  function mpEnsure() {
    if (MP.el) return MP.el;
    var el = document.createElement('div'); el.className = 'mp'; el.id = 'mp'; el.hidden = true;
    el.innerHTML = '<div class="mp-v"><button class="mp-cover" data-act="mpopen" aria-label="Άνοιγμα του επεισοδίου"></button></div>' +
      '<div class="mp-bar"><button class="mp-t" data-act="mpopen"><small>Synergia Podcast</small><b></b></button>' +
      '<button class="mp-b mp-pp" data-act="mppp" aria-label="Αναπαραγωγή"><svg class="ic"><use href="#i-play"/></svg></button>' +
      '<button class="mp-b" data-act="mpx" aria-label="Κλείσιμο του player"><svg class="ic"><use href="#i-close"/></svg></button></div>';
    document.body.appendChild(el);
    MP.el = el; return el;
  }
  function mpPlay(id) {
    if (!/^[\w-]{6,20}$/.test(id)) return;
    var el = mpEnsure(), ep = episodes().filter(function (e) { return e.id === id; })[0];
    el.querySelector('.mp-t b').textContent = ep ? cleanEpTitle(ep.title) : 'Επεισόδιο';
    if (MP.id !== id) {
      MP.id = id; MP.state = -1; MP.ready = false;
      var f = document.createElement('iframe');
      f.src = YT_ORIGIN + '/embed/' + encodeURIComponent(id) + '?autoplay=1&rel=0&playsinline=1&modestbranding=1&enablejsapi=1&origin=' + encodeURIComponent(location.origin);
      f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
      f.setAttribute('allowfullscreen', ''); f.title = 'Επεισόδιο του Synergia Podcast';
      var v = el.querySelector('.mp-v'), old = v.querySelector('iframe');
      if (old) v.removeChild(old);
      v.insertBefore(f, v.firstChild);
      MP.frame = f;
      f.addEventListener('load', mpListen);
      mpPaint();
    }
    el.hidden = false;
    mpLayout();
  }
  /* ζητάμε από το YouTube να μας λέει αν παίζει ή είναι σε παύση */
  function mpListen() {
    var n = 0;
    (function hello() {
      if (!MP.frame || MP.ready || n++ > 25) return;
      mpPost({ event: 'listening', id: 1, channel: 'widget' });
      mpPost({ event: 'command', func: 'addEventListener', args: ['onStateChange'] });
      setTimeout(hello, 400);
    })();
  }
  function mpPost(o) { try { if (MP.frame && MP.frame.contentWindow) MP.frame.contentWindow.postMessage(JSON.stringify(o), YT_ORIGIN); } catch (e) { /* — */ } }
  window.addEventListener('message', function (e) {
    if (!MP.frame || e.source !== MP.frame.contentWindow) return;
    var d; try { d = typeof e.data === 'string' ? JSON.parse(e.data) : e.data; } catch (x) { return; }
    if (!d || !d.event) return;
    if (d.event === 'onReady' || d.event === 'initialDelivery' || d.event === 'infoDelivery') MP.ready = true;
    var st = d.event === 'onStateChange' ? d.info : (d.info && typeof d.info.playerState === 'number' ? d.info.playerState : null);
    if (typeof st === 'number' && st !== MP.state) { MP.state = st; mpPaint(); }
  });
  function mpPlaying() { return MP.state === 1 || MP.state === 3; }
  function mpPaint() {
    var b = MP.el && MP.el.querySelector('.mp-pp'); if (!b) return;
    b.querySelector('use').setAttribute('href', mpPlaying() ? '#i-pause' : '#i-play');
    b.setAttribute('aria-label', mpPlaying() ? 'Παύση' : 'Αναπαραγωγή');
  }
  function mpToggle() {
    var play = !mpPlaying();
    mpPost({ event: 'command', func: play ? 'playVideo' : 'pauseVideo', args: [] });
    MP.state = play ? 1 : 2; mpPaint();
  }
  function mpStop() {
    if (!MP.el) return;
    var f = MP.el.querySelector('iframe'); if (f) f.parentNode.removeChild(f);
    MP.id = null; MP.frame = null; MP.state = -1; MP.ready = false;
    MP.el.hidden = true; mpLayout();
    if (S.route && S.route.name === 'podcast') {
      if (/^#\/podcast\/./.test(location.hash)) history.replaceState(null, '', '#/podcast');
      rerenderSoft();
    }
  }
  function mpLayout() {
    var on = !!(MP.el && MP.id), full = on && S.route && S.route.name === 'podcast';
    document.body.classList.toggle('mp-full', !!full);
    document.body.classList.toggle('mp-mini', on && !full);
  }

  /* ================= templates ================= */
  S.focal = load('syn_focal') || {};
  function focalStyle(p) { var f = S.focal[p.id]; return f ? ' style="object-position:' + esc(f) + '"' : ''; }
  function phHTML(p, size, extraCls) {
    var url = p.img ? (size === 'thumb' ? p.img.thumb : p.img.full) : '';
    if (p.img && p.img.pair) {
      var u2 = size === 'thumb' ? p.img.pair.thumb : p.img.pair.full;
      return '<div class="ph split ' + variant(p.id) + (extraCls ? ' ' + extraCls : '') + '">' + imgTag(url, 'l', '') + imgTag(u2, 'r', '') + '</div>';
    }
    return '<div class="ph ' + variant(p.id) + (extraCls ? ' ' + extraCls : '') + '">' + imgTag(url, '', p.img && p.img.alt).replace('<img ', '<img' + focalStyle(p) + ' ') + '</div>';
  }
  function rowHTML(p, q) {
    var t = esc(p.title);
    if (q) t = highlight(p.title, q);
    return '<a class="row" href="#/a/' + p.id + '">' + phHTML(p, 'thumb') +
      '<div class="bd">' + (isPB(p) ? '<span class="pbtag">Policy Brief</span>' : '') + '<span class="lbl">' + (catsText(p) || 'Άρθρο') + '</span>' +
      '<h4>' + t + '</h4><span class="m">' + esc(dShort(p.date)) + ' · ' + readMins(p) + ' λεπτά ανάγνωση</span></div></a>';
  }
  function heroHTML(p) {
    return '<a class="hero" href="#/a/' + p.id + '">' + phHTML(p, 'full') + '<div class="shade"></div>' +
      '<span class="badge">Νέο</span>' +
      '<div class="txt">' + (p.cat ? '<span class="lbl">' + catsText(p) + '</span>' : '') +
      '<h2>' + esc(p.title) + '</h2><div class="meta">' + (p.author ? esc(p.author.name) + ' · ' : '') + esc(dLong(p.date)) + ' · ' + readMins(p) + ' λεπτά</div></div></a>';
  }
  function skeleton(n) {
    var s = '';
    for (var i = 0; i < n; i++) s += '<div class="sk-row"><div class="skel"></div><div class="sk-lines"><div class="skel" style="width:40%"></div><div class="skel"></div><div class="skel" style="width:75%"></div></div></div>';
    return s;
  }
  function errorHTML() {
    return '<div class="empty"><b>Δεν φόρτωσαν τα άρθρα</b>Έλεγξε τη σύνδεσή σου και δοκίμασε ξανά.<br><button class="btn" data-act="retry">Δοκίμασε ξανά</button></div>';
  }
  function headerHTML() {
    return '<header class="apphead"><div class="hrow"><a class="brand" href="#/"><span class="logo-mark" aria-hidden="true"><i></i><i></i><i></i></span><div><b>SYNERGIA</b><small>for good governance</small></div></a>' +
      '<div class="hacts"><button class="iconbtn" data-act="theme" aria-label="Σκοτεινή / φωτεινή εμφάνιση"><svg><use href="#' + (isDark() ? 'i-sun' : 'i-moon') + '"/></svg></button>' +
      '<a class="iconbtn" href="#/saved" aria-label="Αποθηκευμένα" style="position:relative"><svg><use href="#i-bm"/></svg>' +
      (saved.length ? '<i class="hbadge">' + saved.length + '</i>' : '') + '</a>' +
      '<a class="iconbtn" href="#/search" aria-label="Αναζήτηση"><svg><use href="#i-search"/></svg></a></div></div>' + topNavHTML() + '</header>';
  }
  function epThumb(id) { return 'https://i.ytimg.com/vi/' + encodeURIComponent(id) + '/mqdefault.jpg'; }
  function cleanEpTitle(t) { return String(t || '').replace(/\s*[|–-]\s*Synergia.*$/i, '').trim() || t; }
  function highlight(text, q) {
    var f = fold(text), qf = fold(q).trim();
    if (!qf) return esc(text);
    var i = f.indexOf(qf);
    if (i < 0) return esc(text);
    return esc(text.slice(0, i)) + '<mark>' + esc(text.slice(i, i + qf.length)) + '</mark>' + esc(text.slice(i + qf.length));
  }
  function monthShort(iso) { try { return new Intl.DateTimeFormat('el-GR', { month: 'short' }).format(new Date(iso + 'T12:00:00')).replace('.', ''); } catch (e) { return ''; } }
  function dayNum(iso) { return iso ? String(Number(iso.slice(8, 10))) : '–'; }
  function eventDateLong(iso) {
    if (!iso) return '';
    try { return new Intl.DateTimeFormat('el-GR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso + 'T12:00:00')); } catch (e) { return iso; }
  }

  /* ================= views ================= */
  var V = {};
  var homeShown = 0, homeObs = null;

  function homeList() {
    if (!S.homeCat) return S.posts;
    return S.posts.filter(function (p) { return inCat(p, S.homeCat); });
  }
  V.home = function (el) {
    var chips = '<div class="chips" id="chips"><button class="chip' + (S.homeCat ? '' : ' on') + '" data-cat="0">Όλα</button>' +
      (S.posts.some(isPB) ? '<button class="chip' + (S.homeCat === 'pb' ? ' on' : '') + '" data-cat="pb">Policy Briefs</button>' : '') +
      S.cats.map(function (c) { return '<button class="chip' + (S.homeCat === c.id ? ' on' : '') + '" data-cat="' + c.id + '">' + esc(c.name) + '</button>'; }).join('') + '</div>';
    el.innerHTML = headerHTML() + pushCardHTML() + installCardHTML() + chips + '<div id="hlist"></div><div id="hmore"></div>';
    homeShown = 0;
    renderHomeList(true);
  };
  function renderHomeList(reset) {
    var box = $('#hlist'); if (!box) return;
    var list = homeList();
    if (!S.posts.length) {
      box.innerHTML = S.error ? errorHTML() : '<div class="skel" style="margin:0 20px;border-radius:20px;aspect-ratio:4/3.1"></div>' + skeleton(4);
      $('#hmore').innerHTML = ''; return;
    }
    if (reset) { box.innerHTML = ''; homeShown = 0; }
    if (!list.length) {
      box.innerHTML = S.done ? '<div class="empty"><b>Κανένα άρθρο ακόμα</b>Δεν υπάρχουν άρθρα σε αυτή τη θεματική.</div>' : skeleton(3);
      return moreState(list);
    }
    var html = '';
    var target = Math.min(list.length, homeShown + CFG.batch + (homeShown === 0 ? 1 : 0));
    for (var i = homeShown; i < target; i++) {
      var p = list[i];
      if (i === 0) { html += heroHTML(p) + '<div class="sect"><h3>' + (S.homeCat ? 'Περισσότερα' : 'Πρόσφατα άρθρα') + '</h3><a href="#/topics">Θεματικές →</a></div>'; continue; }
      html += rowHTML(p);
      if (!S.homeCat && i === 3) html += promosHTML();
    }
    homeShown = target;
    box.insertAdjacentHTML('beforeend', html);
    moreState(list);
  }
  function promosHTML() {
    var out = '';
    var ev = upcomingEvents()[0];
    if (ev) {
      out += '<a class="promo ev" href="#/events"><div class="datebox"><b>' + esc(dayNum(ev.date)) + '</b><span>' + esc(monthShort(ev.date)) + '</span></div>' +
        '<div class="bd"><span class="lbl" style="color:#fff">Εκδήλωση · Εγγραφές ανοιχτές</span><b>' + esc(ev.title) + '</b><small>' + esc([ev.time, ev.place].filter(Boolean).join(' · ')) + '</small></div></a>';
    }
    var ep = episodes()[0];
    out += '<a class="promo" href="#/podcast' + (ep ? '/' + encodeURIComponent(ep.id) : '') + '">' +
      (ep ? '<div class="ph v4" style="width:96px;height:62px">' + imgTag(epThumb(ep.id), '', '') + '</div>' : '<div class="ph v4"></div>') +
      '<div class="bd"><span class="lbl">Podcast' + (ep ? ' · Νέο επεισόδιο' : '') + '</span><b>' + esc(ep ? cleanEpTitle(ep.title) : 'Συζητήσεις για καλή διακυβέρνηση') + '</b>' +
      '<small>' + (ep ? esc(ep.published ? dShort(ep.published) : (ep.length || '')) : 'Δες τα επεισόδια') + '</small></div><span class="roundbtn"><svg><use href="#i-play"/></svg></span></a>';
    return out;
  }
  function moreState(list) {
    var m = $('#hmore'); if (!m) return;
    if (homeShown < list.length || !S.done) {
      m.innerHTML = '<div class="more" id="sentinel"><div class="spinner"></div></div>';
      if (homeObs) homeObs.disconnect();
      homeObs = new IntersectionObserver(function (ent) {
        if (ent[0].isIntersecting && homeShown < homeList().length) renderHomeList(false);
      }, { rootMargin: '1400px 0px' });
      homeObs.observe($('#sentinel'));
    } else {
      m.innerHTML = list.length > 3 ? '<div class="end">— ' + list.length + ' άρθρα · αυτά είναι όλα —</div>' : '';
    }
  }

  function topicIcon(name) {
    var n = fold(name);
    if (/ενεργ|κλιματ/.test(n)) return 't-energy';
    if (/εξωτερ|ασφαλ|διεθν/.test(n)) return 't-globe';
    if (/^ηπα|αμερικ/.test(n)) return 't-star';
    if (/θεσμ|δικαιο/.test(n)) return 't-inst';
    if (/δημογρ|οικογ/.test(n)) return 't-family';
    if (/τεχνολ|ψηφιακ/.test(n)) return 't-tech';
    if (/κοινων/.test(n)) return 't-social';
    if (/οικονομ/.test(n)) return 't-econ';
    if (/πολιτικ/.test(n)) return 't-pol';
    return 't-doc';
  }


  /* ================= μπάρα πλοήγησης πάνω ================= */
  function topNavHTML() {
    var n = S.route ? S.route.name : 'home';
    if (/^(topics|podcast|events|calendar)$/.test(n)) n = 'home';
    var it = [['#/', 'home', 'Κεντρική'], ['#/purpose', 'purpose', 'Σκοπός'], ['#/manifesto', 'manifesto', 'Ιδρυτική<span class="full"> Διακήρυξη</span>'], ['#/about', 'about', 'Ποιοι είμαστε']];
    return '<nav class="topnav">' + it.map(function (x) { return '<a href="' + x[0] + '" class="' + (n === x[1] ? 'on' : '') + '">' + x[2] + '</a>'; }).join('') +
      '<a class="join" href="' + CFG.site + '/join-the-team/" target="_blank" rel="noopener">Γίνε μέλος</a></nav>';
  }
  function setHeadH() {
    var h = $('.apphead'); if (h) document.documentElement.style.setProperty('--hh', h.offsetHeight + 'px');
    var nv = $('.topnav'), a = nv && nv.querySelector('a.on');
    if (nv && a) nv.scrollLeft = Math.max(0, a.offsetLeft - (nv.clientWidth - a.offsetWidth) / 2);
  }

  /* ================= Ποιοι είμαστε / μέλη ================= */
  var GROUPS = [
    { id: 'lead', page: 6818, name: 'Ηγεσία', big: true },
    { id: 'found', page: 6834, name: 'Ιδρυτικά Μέλη' },
    { id: 'org', page: 6796, name: 'Οργανωτική Ομάδα', big: true },
    { id: 'new', page: 6735, name: 'Νέα Μέλη' }
  ];
  function parseMembers(html) {
    var d = document.createElement('div'); d.innerHTML = html || '';
    var out = [];
    Array.prototype.forEach.call(d.querySelectorAll('.ekit-wid-con'), function (w) {
      var t = w.querySelector('.profile-title'); if (!t) return;
      var name = t.textContent.replace(/\s+/g, ' ').trim(); if (!name) return;
      var role = ((w.querySelector('.profile-designation') || {}).textContent || '').trim();
      var im = w.querySelector('.ekit-team-img img') || w.querySelector('.ekit-team-modal-img img');
      var src = im ? (im.getAttribute('data-src') || im.getAttribute('src') || '') : '';
      if (/^data:/.test(src)) src = '';
      var bc = w.querySelector('.ekit-team-modal-content'), bio = [];
      if (bc) {
        var ps = bc.querySelectorAll('p');
        if (ps.length) Array.prototype.forEach.call(ps, function (p) { var x = p.textContent.replace(/\s+/g, ' ').trim(); if (x) bio.push(x); });
        else { var x = bc.textContent.replace(/\s+/g, ' ').trim(); if (x) bio.push(x); }
      }
      out.push({ name: name, role: role, img: src, bio: bio });
    });
    return out;
  }
  var memPromise = null;
  function loadMembers() {
    if (S.memLoading && memPromise) return memPromise;
    S.memLoading = true; var changed = false;
    memPromise = Promise.all(GROUPS.map(function (g) {
      return fetch(CFG.wp + '/pages/' + g.page + '?_fields=content').then(function (r) { return r.json(); })
        .then(function (j) { return parseMembers(j && j.content && j.content.rendered); }).catch(function () { return null; });
    })).then(function (res) {
      if (res.some(function (x) { return x && x.length; })) {
        var m = {}; GROUPS.forEach(function (g, i) { m[g.id] = res[i] || (S.members && S.members[g.id]) || []; });
        var changed = JSON.stringify(m) !== JSON.stringify(S.members);
        S.members = m; store('syn_members', { t: Date.now(), m: m });
      } else if (!S.members) { S.memErr = true; changed = true; }
      S.memLoading = false;
      if (changed && S.route && S.route.name === 'about') rerenderSoft();
    });
    return memPromise;
  }
  function memImg(src, w) {
    if (!src) return '';
    var o = src.replace(/^https?:\/\//, '');
    return 'https://i0.wp.com/' + o + '?w=' + w;
  }
  function initials(n) { return n.replace(/^Δ[ρρ]\.\s*/, '').split(/\s+/).map(function (x) { return x.charAt(0); }).slice(0, 2).join(''); }
  function memberArticles(name) {
    var f = fold(name.replace(/^Δρ\.\s*/, '')), parts = f.split(/\s+/);
    var last = parts[parts.length - 1], first = parts[0];
    return S.posts.filter(function (p) {
      var a = fold(p.author && p.author.name || '');
      return a && a.indexOf(last.slice(0, -1)) >= 0 && a.indexOf(first.slice(0, 3)) >= 0;
    });
  }
  function memCard(m, gi, i, big) {
    var ph = m.img ? '<img loading="lazy" src="' + esc(memImg(m.img, big ? 360 : 240)) + '" data-orig="' + esc(m.img) + '" onerror="if(this.dataset.orig&&this.src!==this.dataset.orig){this.src=this.dataset.orig}else{this.remove()}" alt="">' : '';
    return '<button class="mem' + (big ? ' big' : '') + '" data-mem="' + gi + ':' + i + '"><span class="mem-ph"><i>' + esc(initials(m.name)) + '</i>' + ph + '</span>' +
      '<b>' + esc(m.name) + '</b>' + (m.role ? '<small>' + esc(m.role) + '</small>' : '') + '</button>';
  }
  function purposeShort() {
    var t = String(S.purpose || ''), i = t.search(/[HΗ] Συνέργεια είναι/);
    if (i < 0) return 'Μια ανοιχτή κοινότητα σκέψης και δράσης για καλύτερη διακυβέρνηση της Ελλάδας.';
    t = t.slice(i).replace(/^H /, 'Η ');
    var m = t.match(/^.*?\.(\s|$)/);
    return (m ? m[0] : t.slice(0, 300)).trim();
  }
  V.about = function (el) {
    if (!S.members) { var c = load('syn_members'); if (c && c.m) S.members = c.m; }
    if (!S.memTried) { S.memTried = true; loadMembers(); }
    if (!S.purpose) S.purpose = load('syn_purpose') || '';
    if (!S.purpose && !S.maniTried) { S.maniTried = true; loadManifesto(); }
    var q = S.memQ || '', qf = fold(q).trim();
    var total = 0, secs = '';
    if (S.members) {
      GROUPS.forEach(function (g, gi) {
        var list = S.members[g.id] || [], shown = '';
        list.forEach(function (m, i) { if (!qf || fold(m.name + ' ' + m.role).indexOf(qf) >= 0) { shown += memCard(m, gi, i, g.big); total++; } });
        if (shown) secs += '<section class="msec" id="g-' + g.id + '"><div class="sect"><h3>' + esc(g.name) + '</h3></div>' +
          '<div class="mgrid' + (g.big ? ' big' : '') + '">' + shown + '</div></section>';
      });
      if (!secs) secs = '<div class="empty"><b>Κανένα αποτέλεσμα</b>Δοκίμασε άλλο όνομα.</div>';
    } else if (S.memErr) secs = '<div class="empty"><b>Δεν φόρτωσαν τα μέλη</b>Έλεγξε τη σύνδεσή σου.<br><button class="btn" data-act="memretry">Δοκίμασε ξανά</button></div>';
    else secs = '<div class="mgrid big" style="margin-top:16px">' + '<div class="skel" style="aspect-ratio:3/4"></div>'.repeat(4) + '</div>';
    el.innerHTML = headerHTML() +
      '<div class="ahero"><span class="lbl">Synergia Institute for Public Policy</span><h1>Ποιοι είμαστε</h1>' +
      
      '</div>' +
      '<div class="gchips">' + GROUPS.map(function (g) { return '<button class="chip" data-act="memjump" data-g="' + g.id + '">' + esc(g.name) + '</button>'; }).join('') + '</div>' +
      '<div style="padding:4px var(--pad) 0"><label class="searchbar"><svg class="ic"><use href="#i-search"/></svg><input id="memq" type="search" placeholder="Βρες μέλος…" value="' + esc(q) + '"></label></div>' +
      '<div id="msecs">' + secs + '</div>';
    var inp = $('#memq');
    if (inp) inp.addEventListener('input', function () {
      S.memQ = inp.value; var y = window.scrollY; V.about(el); var n = $('#memq'); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } window.scrollTo(0, y);
    });
    document.title = 'Ποιοι είμαστε · Synergia';
  };
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible' && S.route && S.route.name === 'about') loadMembers();
  });
  function showMember(gi, i) {
    var g = GROUPS[gi], m = S.members && S.members[g.id] && S.members[g.id][i]; if (!m) return;
    var arts = articlesBy([m.name]), extra = memberArticles(m.name).filter(function (p) { return arts.indexOf(p) < 0; });
    if (extra.length) arts = S.posts.filter(function (p) { return arts.indexOf(p) >= 0 || extra.indexOf(p) >= 0; });
    profileSheet({ name: m.name, label: g.name, role: m.role, img: m.img, bio: m.bio }, arts);
  }

  /* ================= συντάκτης → προφίλ ================= */
  function authorNames(s) {
    return String(s || '').split(/\s*(?:,|&|\s+και\s+)\s*/).map(function (x) { return x.trim(); }).filter(function (x) { return x.length > 1; });
  }
  function nameKey(n) {
    return fold(n).replace(/[^a-zα-ω\s]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^(δρ|dr|καθ|prof)\s+/, '');
  }
  var FN_ALIAS = [[/^γεωργ/, 'γιωργ'], [/^ιωανν/, 'γιανν'], [/^ιωαν/, 'γιαν'], [/^κωνσταντιν/, 'κωστ'], [/^αθανασ/, 'θανασ'],
    [/^ευαγγελ/, 'βαγγελ'], [/^ελευθερ/, 'λευτερ'], [/^εμμανουηλ/, 'μανωλ'], [/^αικατεριν/, 'κατεριν']];
  function canonFirst(w) { for (var i = 0; i < FN_ALIAS.length; i++) if (FN_ALIAS[i][0].test(w)) return w.replace(FN_ALIAS[i][0], FN_ALIAS[i][1]); return w; }
  function sameName(a, b) {
    if (!a || !b) return false;
    if (a === b) return true;
    var pa = a.split(' '), pb = b.split(' ');
    if (pa.length < 2 || pb.length < 2) return false;
    var la = pa[pa.length - 1], lb = pb[pb.length - 1], k = Math.max(3, Math.min(la.length, lb.length) - 1);
    if (la.slice(0, k) !== lb.slice(0, k)) return false;
    return canonFirst(pa[0]).slice(0, 3) === canonFirst(pb[0]).slice(0, 3);
  }
  function memberFor(name) {
    if (!S.members) { var c = load('syn_members'); if (c && c.m) S.members = c.m; }
    if (!S.members) return null;
    var k = nameKey(name); if (!k) return null;
    for (var gi = 0; gi < GROUPS.length; gi++) {
      var list = S.members[GROUPS[gi].id] || [];
      for (var i = 0; i < list.length; i++) if (sameName(nameKey(list[i].name), k)) return { m: list[i], gi: gi, i: i };
    }
    return null;
  }
  function articlesBy(names) {
    var keys = names.map(nameKey).filter(Boolean);
    return S.posts.filter(function (p) {
      return p.author && authorNames(p.author.name).some(function (n) { var k = nameKey(n); return keys.some(function (x) { return sameName(x, k); }); });
    });
  }
  function ensureMembers() {
    if (!S.members) { var c = load('syn_members'); if (c && c.m) S.members = c.m; }
    if (S.members) return Promise.resolve();
    S.memTried = true;
    return Promise.race([loadMembers(), new Promise(function (r) { setTimeout(r, 4500); })]);
  }
  function authorHTML(p, ini) {
    var meta = esc(dLong(p.date)) + ' · ' + readMins(p) + ' λεπτά ανάγνωση';
    if (!p.author) return '<div class="author"><span class="av">' + esc(ini) + '</span><div><b>Synergia</b>' + meta + '</div></div>';
    var names = authorNames(p.author.name), hit = names.length === 1 ? memberFor(names[0]) : null;
    var av = hit && hit.m.img ? '<img src="' + esc(memImg(hit.m.img, 96)) + '" alt="" onerror="this.remove()">' : '';
    return '<button class="author" data-act="author" data-id="' + p.id + '" aria-label="Προφίλ: ' + esc(p.author.name) + '">' +
      '<span class="av">' + esc(ini) + av + '</span><div><b>' + esc(p.author.name) + '</b>' + meta + '</div>' +
      '<svg class="ic chev" aria-hidden="true"><use href="#i-back"/></svg></button>';
  }
  function openAuthor(full) {
    var names = authorNames(full); if (!names.length) return;
    function go() { if (names.length === 1) showProfile(names[0]); else authorChooser(names); }
    if (S.members || (load('syn_members') || {}).m) { go(); return; }
    toast('Μια στιγμή…'); ensureMembers().then(go);
  }
  function showProfile(name) {
    var hit = memberFor(name), m = hit && hit.m;
    profileSheet({ name: m ? m.name : name, label: hit ? GROUPS[hit.gi].name : 'Συντάκτης', role: m ? m.role : '', img: m ? m.img : '', bio: m ? m.bio : null },
      articlesBy(m ? [m.name, name] : [name]));
  }
  function profileSheet(info, arts) {
    var SHOW = 6, bg = document.createElement('div'); bg.className = 'sheetbg';
    var top = '<div class="mtop">' + (info.img ? '<img src="' + esc(memImg(info.img, 400)) + '" data-orig="' + esc(info.img) + '" onerror="if(this.dataset.orig&&this.src!==this.dataset.orig){this.src=this.dataset.orig}" alt="">' : '<span class="mem-ph"><i>' + esc(initials(info.name)) + '</i></span>') +
      '<div><span class="lbl">' + esc(info.label) + '</span><h3>' + esc(info.name) + '</h3>' + (info.role ? '<small>' + esc(info.role) + '</small>' : '') + '</div></div>';
    var bio = info.bio ? '<div class="mbio">' + (info.bio.length ? info.bio.map(function (x) { return '<p>' + esc(x) + '</p>'; }).join('') : '<p class="muted">Δεν υπάρχει ακόμα βιογραφικό.</p>') + '</div>' : '';
    var list = arts.length ? '<div class="sect" style="padding:18px 0 4px"><h3>' + (arts.length === 1 ? 'Άρθρο' : 'Άρθρα · ' + arts.length) + '</h3></div>' +
      arts.slice(0, SHOW).map(function (x) { return rowHTML(x); }).join('') +
      (arts.length > SHOW ? '<div class="marts-more" hidden>' + arts.slice(SHOW).map(function (x) { return rowHTML(x); }).join('') + '</div><button class="btn ghost mmore" data-more>Όλα τα άρθρα (' + arts.length + ')</button>' : '') : '';
    bg.innerHTML = '<div class="sheet msheet"><div class="grab"></div>' + top + bio + list + '<button class="btn" data-close>Κλείσιμο</button></div>';
    bg.addEventListener('click', function (e) {
      if (e.target === bg || e.target.closest('[data-close]')) { closeSheet(bg); return; }
      var mb = e.target.closest('[data-more]');
      if (mb) { var box = bg.querySelector('.marts-more'); if (box) box.hidden = false; mb.remove(); return; }
      if (e.target.closest('a.row')) bg.remove();
    });
    document.body.appendChild(bg);
    return bg;
  }
  function authorChooser(names) {
    var bg = document.createElement('div'); bg.className = 'sheetbg';
    bg.innerHTML = '<div class="sheet msheet"><div class="grab"></div><div class="sect" style="padding:2px 0 6px"><h3>Συντάκτες</h3></div>' +
      names.map(function (n, i) {
        var hit = memberFor(n), m = hit && hit.m;
        return '<button class="auth-row" data-au="' + i + '">' + (m && m.img ? '<img src="' + esc(memImg(m.img, 120)) + '" alt="">' : '<span class="mem-ph"><i>' + esc(initials(n)) + '</i></span>') +
          '<span><b>' + esc(m ? m.name : n) + '</b>' + (m && m.role ? '<small>' + esc(m.role) + '</small>' : '') + '</span><svg class="ic" aria-hidden="true"><use href="#i-back"/></svg></button>';
      }).join('') + '<button class="btn" data-close>Κλείσιμο</button></div>';
    bg.addEventListener('click', function (e) {
      if (e.target === bg || e.target.closest('[data-close]')) { closeSheet(bg); return; }
      var r = e.target.closest('[data-au]'); if (r) { bg.remove(); showProfile(names[Number(r.getAttribute('data-au'))]); }
    });
    document.body.appendChild(bg);
  }
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-mem]');
    if (t) { var a = t.getAttribute('data-mem').split(':'); showMember(+a[0], +a[1]); return; }
    var j = e.target.closest('[data-act=memjump]');
    if (j) { var s = $('#g-' + j.getAttribute('data-g')); if (s) window.scrollTo({ top: s.getBoundingClientRect().top + window.scrollY - (($('.apphead') || {}).offsetHeight || 0) - 8, behavior: 'smooth' }); return; }
    if (e.target.closest('[data-act=memretry]')) { S.memErr = false; S.memTried = true; loadMembers(); rerenderSoft(); }
  });




  /* η πάνω μπάρα ζει έξω από τη σελίδα (#hdr), ώστε να μένει ακίνητη στο slide */
  (function () {
    var vw = document.getElementById('view'), hs = document.getElementById('hdr');
    if (!vw || !hs || !window.MutationObserver) return;
    function hoist() {
      var h = null, c = vw.firstElementChild;
      while (c) { if (c.classList && c.classList.contains('apphead')) { h = c; break; } c = c.nextElementSibling; }
      if (!h) return;
      hs.innerHTML = ''; hs.appendChild(h);
      var o = vw.querySelectorAll(':scope > .apphead'); for (var i = 0; i < o.length; i++) o[i].remove();
      setHeadH();
    }
    new MutationObserver(hoist).observe(vw, { childList: true });
  })();

  /* ================= swipe ανάμεσα στις καρτέλες (ελαφρύ: μόνο transform, με requestAnimationFrame) ================= */
  (function () {
    var TABS = ['#/', '#/topics', '#/podcast', '#/events', '#/calendar'];
    var NAMES = ['Κεντρική', 'Θεματικές', 'Podcast', 'Εκδηλώσεις', 'Ημερολόγιο'];
    var x0, y0, lx, lt, vx, mode = 0, i0 = -1, raf = 0, curX = 0, V = null, H = null, peek = null, peekJ = -1, busy = false;
    var EASE = 'cubic-bezier(.25,.9,.3,1)';
    function tabIndex() {
      var n = S.route && S.route.name;
      return n === 'home' ? 0 : n === 'topics' ? 1 : n === 'podcast' ? 2 : n === 'events' ? 3 : n === 'calendar' ? 4 : -1;
    }
    function apply(x, ms) {
      var tr = ms ? 'transform ' + ms + 'ms ' + EASE : 'none';
      V.style.transition = tr; V.style.transform = 'translate3d(' + x + 'px,0,0)';
      if (H) { H.style.transition = tr; H.style.transform = 'translate3d(' + (-x) + 'px,0,0)'; }
    }
    function showPeek(j) {
      if (peekJ === j) return;
      peekJ = j;
      if (!peek) { peek = document.createElement('div'); peek.className = 'swpeek'; document.body.appendChild(peek); }
      var a = document.querySelector('.nav a[data-tab]:nth-child(' + (j + 1) + ') svg');
      peek.innerHTML = '<span class="swp-ic">' + (a ? a.outerHTML : '') + '</span><b>' + NAMES[j] + '</b>';
      peek.style.display = '';
    }
    function hidePeek() { if (peek) peek.style.display = 'none'; peekJ = -1; }
    function reset() {
      if (V) { V.style.transition = ''; V.style.transform = ''; }
      if (H) { H.style.transition = ''; H.style.transform = ''; }
      document.body.classList.remove('swiping'); hidePeek(); V = H = null; busy = false;
    }
    document.addEventListener('touchstart', function (e) {
      mode = 0;
      if (busy || e.touches.length !== 1 || (i0 = tabIndex()) < 0 || $('.sheetbg') || $('.storyfs')) return;
      var t = e.target;
      if (t.closest && t.closest('.chips,.gchips,.rvscroll,.topnav,.tbl,input,textarea,iframe,.player,.hscroll')) return;
      x0 = lx = e.touches[0].clientX; y0 = e.touches[0].clientY; lt = Date.now(); vx = 0;
      if (x0 < 20 || x0 > window.innerWidth - 20) return;
      mode = 1;
    }, { passive: true });
    document.addEventListener('touchmove', function (e) {
      if (mode === 0 || mode === 3) return;
      var t = e.touches[0], dx = t.clientX - x0, dy = t.clientY - y0, now = Date.now();
      if (mode === 1) {
        if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
        if (Math.abs(dx) <= Math.abs(dy) * 1.2) { mode = 3; return; }
        mode = 2; V = $('#view'); H = V && V.querySelector('.apphead');
        if (!V) { mode = 0; return; }
        document.body.classList.add('swiping');
      }
      e.preventDefault();
      vx = vx * 0.6 + 0.4 * (t.clientX - lx) / Math.max(1, now - lt); lx = t.clientX; lt = now;
      var j = i0 + (dx < 0 ? 1 : -1), edge = j < 0 || j >= TABS.length;
      if (edge) { hidePeek(); curX = dx * 0.2; } else { showPeek(j); curX = dx; }
      if (!raf) raf = requestAnimationFrame(function () { raf = 0; if (V) apply(curX, 0); });
    }, { passive: false });
    function end() {
      if (mode !== 2) { mode = 0; return; }
      mode = 0; busy = true;
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      var dx = lx - x0, W = window.innerWidth, dir = dx < 0 ? 1 : -1, j = i0 + dir;
      var go = j >= 0 && j < TABS.length && (Math.abs(dx) > W * 0.25 || (Math.abs(vx) > 0.35 && Math.abs(dx) > 30 && (vx < 0) === (dx < 0)));
      if (!go) { apply(0, 220); setTimeout(reset, 230); return; }
      var dur = Math.max(140, Math.min(240, (W - Math.abs(dx)) / Math.max(Math.abs(vx), 1.2)));
      apply(-dir * W, dur);
      setTimeout(function () {
        V.style.transition = 'none'; if (H) H.style.transition = 'none';
        /* η νέα καρτέλα μπαίνει ΑΦΟΥ σχεδιαστεί (το hashchange έρχεται λίγο αργότερα) */
        var entered = false;
        var enter = function () {
          if (entered) return; entered = true;
          V = $('#view'); H = V && V.querySelector('.apphead');
          if (!V) { reset(); return; }
          apply(dir * W * 0.25, 0);
          void V.offsetWidth;
          hidePeek();
          apply(0, 220);
          setTimeout(reset, 230);
        };
        S.onRendered = enter;
        S.swipeNav = true;
        location.hash = TABS[j];
        setTimeout(enter, 400); /* ασφάλεια */
      }, dur);
    }
    document.addEventListener('touchend', end, { passive: true });
    document.addEventListener('touchcancel', function () { if (mode === 2 && V) { busy = true; apply(0, 200); setTimeout(reset, 210); } mode = 0; }, { passive: true });
  })();

  /* ================= Το βιβλίο μας ================= */
  var BOOK = {
    title: 'Προτάσεις Διακυβέρνησης για την Ελλάδα του Μέλλοντος',
    cover: 'https://www.epbooks.gr/wp-content/uploads/2025/11/230030.jpg',
    buy: 'https://www.epbooks.gr/shop/biblia-gia-enilikes/dokimia-meletes/synergeia-protaseis-diakyvernisis-g/'
  };
  S.reviews = load('syn_reviews') || [];
  fetch('data/reviews.json', { cache: 'no-cache' }).then(function (r) { return r.json(); }).then(function (j) {
    if (Array.isArray(j)) { var ch = JSON.stringify(j) !== JSON.stringify(S.reviews); S.reviews = j; store('syn_reviews', j); if (ch && S.route && /^(topics|topic)$/.test(S.route.name)) rerenderSoft(); }
  }).catch(function () {});
  function reviewsHTML() {
    var rv = (S.reviews || []).filter(function (x) { return x && x.quote; });
    if (!rv.length) return '';
    return '<div class="reviews"><div class="sect" style="padding-top:14px"><h3>Είπαν για εμάς</h3></div><div class="rvscroll">' + rv.map(function (x) {
      var who = '<b>' + esc(x.name || '') + '</b>' + (x.role ? '<small>' + esc(x.role) + '</small>' : '');
      return '<figure class="rv"><span class="rvq">“</span><blockquote>' + esc(x.quote) + '</blockquote><figcaption>' +
        (x.url ? '<a href="' + esc(x.url) + '" target="_blank" rel="noopener">' + who + '</a>' : who) + '</figcaption></figure>';
    }).join('') + '</div></div>';
  }
  function bookCardHTML() {
    return '<div class="book"><a class="book-cover" href="' + BOOK.buy + '" target="_blank" rel="noopener">' +
      '<img src="https://i0.wp.com/' + BOOK.cover.replace(/^https?:\/\//, '') + '?w=300" data-orig="' + BOOK.cover + '" onerror="if(this.src!==this.dataset.orig){this.src=this.dataset.orig}else{this.parentNode.classList.add(\'noimg\');this.remove()}" alt="Εξώφυλλο"><i>SYNERGIA</i></a>' +
      '<div class="book-bd"><span class="lbl">Το βιβλίο μας</span><b>' + esc(BOOK.title) + '</b>' +
      '<small>Συλλογικός τόμος · 50 συγγραφείς · Εκδόσεις Παπαδόπουλος</small>' +
      '<div class="book-acts"><a class="btn small" href="' + BOOK.buy + '" target="_blank" rel="noopener">Αγόρασέ το</a>' +
      '</div></div></div>' + reviewsHTML();
  }

  /* ================= Ιδρυτική Διακήρυξη ================= */
  var MANI = { page: 120, key: 'syn_manifesto' };
  function manifestoStripHTML() {
    return '<a class="mstrip" href="#/manifesto"><span class="mstrip-ic"><svg class="ic"><use href="#t-doc"/></svg></span>' +
      '<span class="mstrip-bd"><span class="lbl">Ιδρυτική Διακήρυξη</span><em>«Από το ατομικό εγώ στο συλλογικό εμείς»</em></span>' +
      '<span class="mstrip-go">Διάβασε →</span></a>';
  }
  function parseManifesto(html) {
    var d = document.createElement('div'); d.innerHTML = html || '';
    Array.prototype.forEach.call(d.querySelectorAll('style,script'), function (x) { x.remove(); });
    var at = d.querySelector('.about-title'), ac = d.querySelector('.about-containt');
    if (ac) {
      S.purposeObj = {
        title: at ? at.textContent.replace(/\s+/g, ' ').trim() : '',
        paras: ac.innerHTML.split(/<br\s*\/?>\s*<br\s*\/?>/i).map(function (h) { return decode(h).replace(/\s+/g, ' ').replace(/^H /, 'Η ').trim(); }).filter(Boolean)
      };
      store('syn_purpose2', S.purposeObj);
    }
    var ws = d.querySelectorAll('.elementor-widget'), on = false, out = [], purpose = [];
    for (var i = 0; i < ws.length; i++) {
      var w = ws[i], t = (w.textContent || '').replace(/\s*\n\s*/g, ' ').replace(/\s+/g, ' ').trim();
      if (/elementor-widget-heading/.test(w.className)) { if (/διακήρυξ/i.test(t)) { on = true; continue; } if (on && out.length) break; continue; }
      if (on && /elementor-widget-text-editor/.test(w.className) && t) out.push(t);
      else if (!on && t && !/elementor-widget-(heading|spacer)/.test(w.className)) purpose.push(t);
    }
    if (!out.length) return null;
    S.purpose = purpose.join(' ').trim(); store('syn_purpose', S.purpose);
    return out.map(function (t) {
      var m = t.match(/^(\d)\)\s*(.*)$/);
      if (m) return { type: 'point', n: m[1], text: m[2] };
      if (/^[–-]\s/.test(t)) return { type: 'list', items: t.split(/\s*[–]\s*/).filter(Boolean) };
      return { type: 'p', text: t };
    });
  }
  function loadManifesto() {
    if (S.maniLoading) return; S.maniLoading = true;
    fetch(CFG.wp + '/pages/' + MANI.page + '?_fields=content,modified').then(function (r) { return r.json(); }).then(function (j) {
      var parts = parseManifesto(j && j.content && j.content.rendered);
      if (parts) { S.manifesto = parts; store(MANI.key, parts); } else S.maniErr = true;
    }).catch(function () { S.maniErr = true; }).then(function () {
      S.maniLoading = false; if (S.route && /^(manifesto|purpose|about)$/.test(S.route.name)) rerenderSoft();
    });
  }

  V.purpose = function (el) {
    var po = S.purposeObj || load('syn_purpose2');
    if (!S.purposeObj && !S.maniTried) { S.maniTried = true; loadManifesto(); }
    var body;
    if (po && po.paras && po.paras.length) body = po.paras.map(function (t, i) { return '<p' + (i === 0 ? ' class="dc"' : '') + '>' + esc(t) + '</p>'; }).join('');
    else if (S.maniErr) body = '<div class="empty"><b>Δεν φόρτωσε</b>Έλεγξε τη σύνδεσή σου.</div>';
    else body = '<div class="skel" style="height:14px;margin-top:20px"></div><div class="skel" style="height:14px;margin-top:12px"></div><div class="skel" style="height:14px;width:70%;margin-top:12px"></div>';
    el.innerHTML = headerHTML() + '<div class="mhero"><span class="lbl">Ο σκοπός μας</span><h1>' + esc(po && po.title || 'Ουσιαστικότερος διάλογος, παραγωγή πολιτικής') + '</h1></div>' +
      '<div class="art mart"><div class="body">' + body + '</div>' +
      '<a class="mnext" href="#/manifesto"><span class="lbl">Διάβασε ακόμα</span><b>Ιδρυτική Διακήρυξη</b><i>→</i></a>' +
      '<a class="mnext" href="#/about"><span class="lbl">Γνώρισέ μας</span><b>Ποιοι είμαστε</b><i>→</i></a></div>';
    document.title = 'Ο σκοπός μας · Synergia';
  };

  V.manifesto = function (el) {
    var parts = S.manifesto || load(MANI.key);
    if (!S.manifesto && !S.maniTried) { S.maniTried = true; loadManifesto(); }
    var body = '';
    if (parts) {
      var firstP = true;
      parts.forEach(function (x) {
        if (x.type === 'point') body += '<div class="mpoint"><b>' + esc(x.n) + '</b><p>' + esc(x.text) + '</p></div>';
        else if (x.type === 'list') body += '<ul class="mlist">' + x.items.map(function (it) { return '<li>' + esc(it) + '</li>'; }).join('') + '</ul>';
        else { body += '<p' + (firstP ? ' class="dc"' : '') + '>' + esc(x.text) + '</p>'; firstP = false; }
      });
    } else if (S.maniErr) {
      body = '<div class="empty"><b>Δεν φόρτωσε η διακήρυξη</b>Έλεγξε τη σύνδεσή σου.<br><a class="btn" href="' + CFG.site + '/sxetika-me-emas/" target="_blank" rel="noopener">Άνοιξέ τη στο site</a></div>';
    } else body = '<div class="skel" style="height:14px;margin-top:20px"></div><div class="skel" style="height:14px;margin-top:12px"></div><div class="skel" style="height:14px;width:70%;margin-top:12px"></div>';
    el.innerHTML = headerHTML() + '<div class="mhero"><span class="lbl">Ποιοι είμαστε</span><h1>Ιδρυτική<br>Διακήρυξη</h1>' +
      '<p>Γιατί δημιουργήσαμε τη Synergia: μια ανοιχτή κοινότητα σκέψης και δράσης για καλύτερη διακυβέρνηση.</p></div>' +
      '<div class="art mart"><div class="body">' + body + '</div>' +
      (parts ? '<div class="mend"><span class="logo-mark" aria-hidden="true"><i></i><i></i><i></i></span><b>SYNERGIA</b><small>for good governance</small>' +
        '<a class="btn ghost small" href="' + CFG.site + '/sxetika-me-emas/" target="_blank" rel="noopener">Σχετικά με εμάς στο site ↗</a></div>' : '') +
      '</div>';
    document.title = 'Ιδρυτική Διακήρυξη · Synergia';
  };

  V.topics = function (el) {
    var pbN = S.posts.filter(isPB).length;
    var tiles = (pbN ? '<a class="tile wide pbtile" href="#/t/pb"><div class="ph v2"></div><svg class="ticon"><use href="#t-pdf"/></svg>' +
      '<div class="bd"><span class="lbl" style="color:var(--sky);display:block;margin-bottom:6px">Μελέτες &amp; προτάσεις</span><b>Συλλογικός τόμος &amp; Policy Briefs</b><small>Το βιβλίο μας και οι μελέτες μας</small></div></a>' : '') +
      S.cats.map(function (c, i) {
      var n = catCount(c.id);
      return '<a class="tile" href="#/t/' + c.id + '"><div class="ph ' + variant(c.id) + '"></div>' +
        '<svg class="ticon"><use href="#' + topicIcon(c.name) + '"/></svg>' +
        '<div class="bd"><b>' + esc(c.name) + '</b></div></a>';
    }).join('');
    el.innerHTML = headerHTML() + '<div class="bigtitle"><span class="lbl">Εξερεύνησε</span><h1>Θεματικές</h1><p>Όλα τα άρθρα της Synergia, οργανωμένα ανά πεδίο πολιτικής.</p></div>' +
      (S.cats.length ? '<div class="tgrid">' + tiles + '</div>' : (S.error ? errorHTML() : '<div class="tgrid">' + '<div class="skel" style="aspect-ratio:1"></div>'.repeat(4) + '</div>')) +
      '<div class="sect"><h3>Αναζήτηση</h3></div><div style="padding:0 var(--pad)"><a class="searchbar" href="#/search"><svg class="ic"><use href="#i-search"/></svg><span style="font-size:15px">Ψάξε άρθρο, θέμα, πρόσωπο…</span></a></div>';
  };

  V.topic = function (el, id) {
    id = id === 'pb' ? 'pb' : Number(id);
    var c = id === 'pb' ? { name: 'Μελέτες & προτάσεις' } : S.catById[id];
    var list = S.posts.filter(function (p) { return inCat(p, id); });
    el.innerHTML = '<header class="pagehead"><a class="iconbtn" href="#/topics" data-back aria-label="Πίσω"><svg><use href="#i-back"/></svg></a><h1>' + esc(c ? c.name : 'Θεματική') + '</h1></header>' +
      (id === 'pb' ? bookCardHTML() : '') +
      (id === 'pb' ? '<div class="sect"><h3>Policy Briefs</h3></div>' : '') +
      (list.length ? list.map(function (p) { return rowHTML(p); }).join('') : (S.done ? '<div class="empty"><b>Κανένα άρθρο</b>Δεν υπάρχουν ακόμα άρθρα εδώ.</div>' : skeleton(4))) +
      (!S.done && list.length ? '<div class="more"><div class="spinner"></div></div>' : '');
  };

  V.search = function (el, q) {
    q = q ? decodeURIComponent(q) : '';
    el.innerHTML = '<header class="pagehead"><a class="iconbtn" href="#/" data-back aria-label="Πίσω"><svg><use href="#i-back"/></svg></a>' +
      '<label class="searchbar"><svg class="ic"><use href="#i-search"/></svg><input id="q" type="search" enterkeyhint="search" autocomplete="off" placeholder="Αναζήτηση άρθρων" value="' + esc(q) + '"></label></header><div id="sres"></div>';
    var inp = $('#q');
    var run = function () {
      var v = inp.value, f = fold(v).trim(), out = $('#sres');
      history.replaceState(null, '', '#/search' + (v ? '/' + encodeURIComponent(v) : ''));
      if (!f) {
        out.innerHTML = '<div class="hint">Θεματικές</div><div class="chips" style="flex-wrap:wrap">' +
          S.cats.map(function (c) { return '<a class="chip" href="#/t/' + c.id + '">' + esc(c.name) + '</a>'; }).join('') + '</div>' +
          (S.posts.length ? '<div class="hint">Πρόσφατα</div>' + S.posts.slice(0, 5).map(function (p) { return rowHTML(p); }).join('') : '');
        return;
      }
      var terms = f.split(/\s+/).filter(Boolean);
      var res = S.posts.map(function (p) {
        var t = fold(p.title), sc = 0;
        for (var i = 0; i < terms.length; i++) {
          if (p.key.indexOf(terms[i]) < 0) return null;
          sc += t.indexOf(terms[i]) >= 0 ? 5 : 1;
        }
        return { p: p, s: sc };
      }).filter(Boolean).sort(function (a, b) { return b.s - a.s || new Date(b.p.date) - new Date(a.p.date); });
      out.innerHTML = '<div class="hint">' + res.length + (res.length === 1 ? ' αποτέλεσμα' : ' αποτελέσματα') + '</div>' +
        (res.length ? res.map(function (r) { return rowHTML(r.p, v); }).join('') :
          '<div class="empty"><b>Δεν βρέθηκε κάτι</b>Δοκίμασε άλλη λέξη, π.χ. «ενέργεια» ή «Ευρώπη».</div>') +
        (!S.done ? '<div class="more"><div class="spinner"></div></div>' : '');
    };
    var t; inp.addEventListener('input', function () { clearTimeout(t); t = setTimeout(run, 120); });
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') inp.blur(); });
    run();
    if (!q) setTimeout(function () { inp.focus(); }, 60);
    V.search.rerun = run;
  };

  V.article = function (el, id) {
    var p = S.byId[Number(id)];
    if (!p) {
      el.innerHTML = '<div class="art-top"><a class="glass" href="#/" data-back aria-label="Πίσω"><svg><use href="#i-back"/></svg></a></div>' +
        (S.done ? '<div style="padding-top:90px"><div class="empty"><b>Δεν βρέθηκε το άρθρο</b><a class="btn" href="#/">Στην αρχική</a></div></div>' :
          '<div class="skel" style="height:300px;border-radius:0"></div><div style="padding:24px 22px"><div class="skel" style="height:14px;width:40%"></div><div class="skel" style="height:26px;margin-top:14px"></div><div class="skel" style="height:26px;width:70%;margin-top:10px"></div></div>');
      if (!S.done) fetchSingle(id);
      return;
    }
    var body = sanitize(p.html, p.img ? [p.img.full].concat(p.img.pair ? [p.img.pair.full] : []) : []);
    var initials = p.author ? p.author.name.split(/\s+/).filter(function (w) { return w !== 'και' && w !== '&'; }).map(function (w) { return w.charAt(0); }).join('').slice(0, 2).toUpperCase() : 'S';
    var related = S.posts.filter(function (x) { return x.id !== p.id && p.cat && postCats(x).indexOf(p.cat) >= 0; }).slice(0, 3);
    if (related.length < 3) related = related.concat(S.posts.filter(function (x) { return x.id !== p.id && related.indexOf(x) < 0; }).slice(0, 3 - related.length));
    el.innerHTML = '<div class="progress" id="prog"></div>' +
      '<div class="art-top"><a class="glass" href="#/" data-back aria-label="Πίσω"><svg><use href="#i-back"/></svg></a>' +
      '<div style="display:flex;gap:8px"><button class="glass" data-act="font" aria-label="Μέγεθος γραμμάτων"><svg><use href="#i-text"/></svg></button>' +
      '<button class="glass' + (isSaved(p.id) ? ' on' : '') + '" data-act="save" data-id="' + p.id + '" aria-label="Αποθήκευση"><svg><use href="#' + (isSaved(p.id) ? 'i-bmf' : 'i-bm') + '"/></svg></button></div></div>' +
      '<div class="art-hero">' + (p.img ? phHTML(p, 'full') : '<div class="ph ' + variant(p.id) + '"></div>') + '<div class="grad"></div></div>' +
      '<article class="art">' + (p.cat ? '<div class="catlinks">' + postCats(p).map(function (id) { return '<a class="lbl" href="#/t/' + id + '">' + esc(catName(id)) + '</a>'; }).join('<i>·</i>') + '</div>' : '') +
      '<h1>' + esc(p.title) + '</h1>' +
      authorHTML(p, initials) +
      '<div class="body" id="abody"></div>' +
      '<a class="source" href="' + esc(p.link) + '" target="_blank" rel="noopener"><svg class="ic" style="color:var(--royal)"><use href="#i-ext"/></svg><div><b>Δες το στο synergia.org.gr</b>Το άρθρο στην ιστοσελίδα της Synergia</div></a>' +
      (related.length ? '<div class="related"><div class="sect"><h3>Διάβασε επίσης</h3></div>' + related.map(function (x) { return rowHTML(x); }).join('') + '</div>' : '') +
      '</article>' +
      '<div class="share"><a href="https://wa.me/?text=' + encodeURIComponent(p.title + ' ' + p.link) + '" target="_blank" rel="noopener"><svg class="ic"><use href="#i-wa"/></svg>WhatsApp</a>' +
      '<a href="viber://forward?text=' + encodeURIComponent(p.title + ' ' + p.link) + '"><svg class="ic"><use href="#i-viber"/></svg>Viber</a>' +
      '<button data-act="story" data-id="' + p.id + '"><svg class="ic"><use href="#i-story"/></svg>Story</button>' +
      '<button data-act="share" data-id="' + p.id + '"><svg class="ic"><use href="#i-share"/></svg>Άλλο</button></div>';
    var ab = $('#abody'); ab.appendChild(body);
    Array.prototype.slice.call(ab.children, 0, 4).forEach(function (el) {
      var tx = el.textContent.trim();
      if (el.tagName === 'P' && p.author && tx.length < 140 && tx.indexOf(p.author.raw) >= 0 && /^(Άρθρο|ΆΡΘΡΟ|Αρθρο|Κείμενο|Γράφει|Του|Της)/.test(tx)) el.remove();
      else if (/^(Πρώτη δημοσίευση|Δημοσιεύθηκε|Δημοσιεύτηκε|Αναδημοσίευση)/.test(tx) && tx.length < 260) el.className = 'note';
    });
    if (p.pubNote && !ab.querySelector('.note')) {
      var nt = document.createElement('p'); nt.className = 'note'; nt.textContent = p.pubNote;
      ab.insertBefore(nt, ab.firstChild);
    }
    var firstP = ab.querySelector('p:not(.note)');
    if (firstP && (ab.firstElementChild === firstP || (ab.firstElementChild.className === 'note' && ab.firstElementChild.nextElementSibling === firstP)) && firstP.textContent.trim().length > 160 && /^[A-Za-zΑ-Ωα-ωΆ-ώ]/.test(firstP.textContent.trim())) firstP.classList.add('dc');
    document.title = p.title + ' · Synergia';
    if (p.author && !S.members) ensureMembers().then(function () {
      var b = document.querySelector('.author[data-id="' + p.id + '"]');
      if (b && S.members && S.route && S.route.name === 'article' && String(S.route.arg) === String(p.id)) b.outerHTML = authorHTML(p, initials);
    });
  };
  var singleTried = {};
  function fetchSingle(id) {
    if (singleTried[id]) return; singleTried[id] = 1;
    fetchJSON(CFG.wp + '/posts/' + encodeURIComponent(id) + '?_embed=author,wp:featuredmedia')
      .then(function (res) { addPosts([res.json]); if (S.route && S.route.name === 'article') render(); })
      .catch(function () {});
  }

  var ALLOWED = { P: 1, H2: 1, H3: 1, H4: 1, H5: 1, H6: 1, UL: 1, OL: 1, LI: 1, BLOCKQUOTE: 1, A: 1, STRONG: 1, B: 1, EM: 1, I: 1, U: 1, BR: 1, IMG: 1, FIGURE: 1, FIGCAPTION: 1, TABLE: 1, THEAD: 1, TBODY: 1, TR: 1, TD: 1, TH: 1, SUP: 1, SUB: 1, HR: 1 };
  var DROP = { SCRIPT: 1, STYLE: 1, NOSCRIPT: 1, FORM: 1, INPUT: 1, BUTTON: 1, SVG: 1, OBJECT: 1, EMBED: 1, LINK: 1, META: 1 };
  function sanitize(html, heroUrls) {
    var doc = parser.parseFromString('<!doctype html><body>' + (html || ''), 'text/html');
    var frag = document.createDocumentFragment();
    var heroLeft = (heroUrls || []).slice();
    function walk(src, dst) {
      Array.prototype.forEach.call(src.childNodes, function (n) {
        if (n.nodeType === 3) { dst.appendChild(document.createTextNode(n.nodeValue)); return; }
        if (n.nodeType !== 1) return;
        var tag = n.tagName;
        if (DROP[tag]) return;
        if (tag === 'IFRAME') {
          var s = n.getAttribute('src') || '';
          if (/^https:\/\/(www\.)?(youtube(-nocookie)?\.com|player\.vimeo\.com)\//.test(s)) {
            var w = document.createElement('div'); w.className = 'vid';
            var f = document.createElement('iframe'); f.src = s; f.setAttribute('allowfullscreen', ''); f.setAttribute('loading', 'lazy');
            f.setAttribute('allow', 'encrypted-media; picture-in-picture'); w.appendChild(f); dst.appendChild(w);
          }
          return;
        }
        if (tag === 'IMG') {
          var u = bestFromSrcset(n, 900);
          if (!u || /^data:/.test(u)) return;
          for (var hi = 0; hi < heroLeft.length; hi++) if (sameFile(u, heroLeft[hi])) { heroLeft.splice(hi, 1); return; }
          var w = Number(n.getAttribute('width')) || 0;
          var link = n.closest('a'), href = link && link.getAttribute('href') || '';
          if (/\.pdf(\?|#|$)/i.test(href) || /pdf[^/]*\.(png|jpe?g|svg|gif|webp)$/i.test(u)) {
            if (/\.pdf(\?|#|$)/i.test(href)) {
              var card = document.createElement('a'); card.className = 'pdfcard'; card.href = href; card.target = '_blank'; card.rel = 'noopener';
              card.innerHTML = '<span class="pdfic">PDF</span><span><b>Κατέβασε το κείμενο</b><small>' + esc(decodeURIComponent(href.split('/').pop()).replace(/[-_]+/g, ' ').replace(/\.pdf.*$/i, '')) + '</small></span>';
              dst.appendChild(card);
            }
            return;
          }
          var im = document.createElement('img'); im.src = u; im.alt = n.getAttribute('alt') || ''; im.loading = 'lazy'; im.decoding = 'async';
          if (isIcon(n)) { im.className = 'small'; if (w) im.width = w; }
          im.onerror = function () { im.remove(); };
          dst.appendChild(im); return;
        }
        if (tag === 'H1') tag = 'H2';
        if (tag === 'TABLE') {
          var wrap = document.createElement('div'); wrap.className = 'tbl';
          var t = document.createElement('table'); walk(n, t); wrap.appendChild(t); dst.appendChild(wrap); return;
        }
        if (!ALLOWED[tag]) { walk(n, dst); return; }
        var el = document.createElement(tag);
        if (tag === 'A' && /\.pdf(\?|#|$)/i.test(n.getAttribute('href') || '') && n.querySelector('img') && !n.textContent.trim()) { walk(n, dst); return; }
        if (tag === 'A') {
          var href = n.getAttribute('href') || '';
          if (/^(https?:|mailto:|tel:)/i.test(href)) { el.href = href; el.target = '_blank'; el.rel = 'noopener'; }
        }
        if ((tag === 'TD' || tag === 'TH') && n.getAttribute('colspan')) el.colSpan = Number(n.getAttribute('colspan')) || 1;
        walk(n, el);
        dst.appendChild(el);
      });
    }
    walk(doc.body, frag);
    // καθάρισμα κενών παραγράφων / άδειων figure
    Array.prototype.slice.call(frag.querySelectorAll('p,figure,h2,h3,h4,li,blockquote,strong,em')).forEach(function (e) {
      if (!e.textContent.replace(/ /g, '').trim() && !e.querySelector('img,iframe,br+br')) e.remove();
    });
    var box = document.createElement('div');
    box.appendChild(frag);
    // κείμενο εκτός παραγράφων → παράγραφος
    Array.prototype.slice.call(box.childNodes).forEach(function (n) {
      if (n.nodeType === 3) {
        if (!n.nodeValue.trim()) { n.remove(); return; }
        var pp = document.createElement('p'); n.parentNode.insertBefore(pp, n); pp.appendChild(n);
      } else if (n.nodeType === 1 && /^(STRONG|B|EM|I|A|U|BR)$/.test(n.tagName)) {
        if (n.tagName === 'BR') { n.remove(); return; }
        var pq = document.createElement('p'); n.parentNode.insertBefore(pq, n); pq.appendChild(n);
      }
    });
    Array.prototype.slice.call(box.querySelectorAll('p')).forEach(function (pp) {
      var ims = pp.querySelectorAll('img:not(.small)');
      if (ims.length >= 2 && !pp.textContent.replace(/\u00a0/g, '').trim()) {
        var row = document.createElement('div'); row.className = 'imgrow' + (ims.length > 2 ? ' many' : '');
        Array.prototype.forEach.call(ims, function (im) { row.appendChild(im); });
        pp.parentNode.replaceChild(row, pp);
      }
    });
    var out = document.createDocumentFragment();
    while (box.firstChild) out.appendChild(box.firstChild);
    return out;
  }

  V.podcast = function (el, vid) {
    var eps = episodes();
    var noFeed = !eps.length;
    var cur = vid ? decodeURIComponent(vid) : '';
    if (cur) mpPlay(cur);
    var now = MP.id || '';
    var chUrl = 'https://www.youtube.com/channel/' + CFG.ytChannel;
    el.innerHTML = headerHTML() + (now ? '<div class="mp-slot" aria-hidden="true"></div>' : '') + '<div class="podhead"><span class="lbl">Synergia Podcast</span><h1>Συζητήσεις για<br>καλή διακυβέρνηση</h1>' +
      '<p>Ομιλητές από τις εκδηλώσεις μας και μέλη της Synergia για τα θέματα που διαμορφώνουν την Ελλάδα του αύριο.</p>' +
      '<div class="acts">' + (eps.length ? '<a class="btn light small" href="#/podcast/' + encodeURIComponent(eps[0].id) + '"><svg class="ic" style="fill:currentColor;stroke:none;width:14px;height:14px"><use href="#i-play"/></svg>Τελευταίο επεισόδιο</a>' : '') +
      '<a class="btn small" style="background:rgba(255,255,255,.14);border:1px solid rgba(255,255,255,.3)" href="' + chUrl + '?sub_confirmation=1" target="_blank" rel="noopener"><svg class="ic"><use href="#i-yt"/></svg>Εγγραφή στο κανάλι</a></div></div>' +
      (noFeed ?
        (S.feedTried || S.feed ? '<div class="sect"><h3>Όλα τα επεισόδια</h3></div><div class="ytall"><iframe loading="lazy" src="https://www.youtube-nocookie.com/embed/videoseries?list=UU' +
          CFG.ytChannel.slice(2) + '&rel=0&playsinline=1" allow="encrypted-media; picture-in-picture; fullscreen" allowfullscreen title="Synergia Podcast"></iframe></div>' +
          '<p style="padding:12px var(--pad);font-size:13px;color:var(--muted)">Πάτα το εικονίδιο λίστας πάνω δεξιά στο βίντεο για να διαλέξεις επεισόδιο.</p>'
          : skeleton(4)) :
        '<div class="sect"><h3>Επεισόδια <span style="font:600 13px var(--sans);color:var(--muted)">' + eps.length + '</span></h3><a href="' + chUrl + '/videos" target="_blank" rel="noopener">YouTube ↗</a></div>' +
        eps.map(function (e) {
          return '<a class="ep' + (e.id === now ? ' now' : '') + '" href="#/podcast/' + encodeURIComponent(e.id) + '"><div class="thumb">' + imgTag(epThumb(e.id), '', '') + '<i><svg><use href="#i-play"/></svg></i></div>' +
            '<div class="bd"><span class="lbl">' + (e.id === now ? 'Παίζει τώρα' : esc(e.published ? dShort(e.published) : (e.ago || 'Επεισόδιο'))) + '</span><b>' + esc(cleanEpTitle(e.title)) + '</b>' +
            (e.length ? '<small>' + esc(e.length) + '</small>' : '') + '</div></a>';
        }).join('') +
        '<div class="more"><a class="btn ghost" href="' + chUrl + '/videos" target="_blank" rel="noopener"><svg class="ic"><use href="#i-yt"/></svg>Όλα τα βίντεο στο YouTube</a></div>');
    if (cur) window.scrollTo(0, 0);
  };


  /* ================= Synergia Calendar ================= */
  var ICS_HTTP = CFG.api.replace('?api=1', '?ics=1');
  var ICS_WEBCAL = ICS_HTTP.replace(/^https:/, 'webcal:');
  var GCAL_SUB = 'https://calendar.google.com/calendar/render?cid=' + encodeURIComponent(ICS_WEBCAL);
  var MONTHS = ['Ιανουάριος', 'Φεβρουάριος', 'Μάρτιος', 'Απρίλιος', 'Μάιος', 'Ιούνιος', 'Ιούλιος', 'Αύγουστος', 'Σεπτέμβριος', 'Οκτώβριος', 'Νοέμβριος', 'Δεκέμβριος'];
  function calEvents() {
    var c = S.feed && S.feed.calendar;
    if (!c) c = ((S.feed && S.feed.events) || []).map(function (e) { return { id: 'f' + e.id, title: e.title, date: e.date, time: e.time, place: e.place, desc: e.desc, link: e.link, kind: 'form', open: true }; });
    return c.filter(function (e) { return e.date; });
  }
  function ymd(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  S.calMonth = null; S.calDay = null;
  function gcalTemplate(e) {
    var d = e.date.replace(/-/g, ''), tm = String(e.time || '').match(/(\d{1,2})[:.](\d{2})/), dates;
    if (tm) {
      var h = ('0' + tm[1]).slice(-2), m = tm[2], eh = ('0' + Math.min(23, Number(tm[1]) + 2)).slice(-2);
      dates = d + 'T' + h + m + '00/' + d + 'T' + eh + m + '00';
    } else {
      var n = new Date(e.date + 'T12:00:00'); n.setDate(n.getDate() + 1);
      dates = d + '/' + ymd(n).replace(/-/g, '');
    }
    return 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent(e.title) + '&dates=' + dates +
      '&ctz=Europe/Athens' + (e.place ? '&location=' + encodeURIComponent(e.place) : '') +
      '&details=' + encodeURIComponent((e.desc ? e.desc + '\n\n' : '') + (e.link ? 'Εγγραφή: ' + e.link : 'Synergia'));
  }
  function icsText(evs) {
    var esc2 = function (x) { return String(x || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n'); };
    var L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Synergia//App//EL', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
    var stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    evs.forEach(function (e) {
      var d = e.date.replace(/-/g, ''), tm = String(e.time || '').match(/(\d{1,2})[:.](\d{2})/);
      L.push('BEGIN:VEVENT', 'UID:' + e.id + '@synergia.org.gr', 'DTSTAMP:' + stamp);
      if (tm) {
        var h = ('0' + tm[1]).slice(-2), eh = ('0' + Math.min(23, Number(tm[1]) + 2)).slice(-2);
        L.push('DTSTART;TZID=Europe/Athens:' + d + 'T' + h + tm[2] + '00', 'DTEND;TZID=Europe/Athens:' + d + 'T' + eh + tm[2] + '00');
      } else {
        var n = new Date(e.date + 'T12:00:00'); n.setDate(n.getDate() + 1);
        L.push('DTSTART;VALUE=DATE:' + d, 'DTEND;VALUE=DATE:' + ymd(n).replace(/-/g, ''));
      }
      L.push('SUMMARY:' + esc2(e.title));
      if (e.place) L.push('LOCATION:' + esc2(e.place));
      if (e.link) L.push('DESCRIPTION:' + esc2('Εγγραφή: ' + e.link), 'URL:' + e.link);
      L.push('END:VEVENT');
    });
    L.push('END:VCALENDAR');
    return L.join('\r\n');
  }
  function downloadICS(evs) {
    if (!evs.length) { toast('Δεν υπάρχουν επερχόμενες δράσεις'); return; }
    var blob = new Blob([icsText(evs)], { type: 'text/calendar;charset=utf-8' });
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'synergia.ics';
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
    toast('Άνοιξε το αρχείο «synergia.ics» για να μπουν στο ημερολόγιό σου');
  }
  function androidSyncSheet() {
    var bg = document.createElement('div'); bg.className = 'sheetbg';
    var mail = 'mailto:?subject=' + encodeURIComponent('Ημερολόγιο Synergia') + '&body=' + encodeURIComponent('Άνοιξε αυτό το link από υπολογιστή για να προστεθεί το ημερολόγιο της Synergia στο Google Calendar σου:\n\n' + GCAL_SUB);
    bg.innerHTML = '<div class="sheet"><div class="grab"></div><h3>Αυτόματος συγχρονισμός στο Android</h3>' +
      '<p style="font-size:14px;color:var(--muted);line-height:1.55;margin-bottom:6px">Η εφαρμογή Google Calendar στο κινητό δεν επιτρέπει προσθήκη ημερολογίου από link. Γίνεται <b>μία φορά από υπολογιστή</b> και μετά οι δράσεις εμφανίζονται μόνες τους και στο κινητό.</p>' +
      '<ol><li>Στείλε στον εαυτό σου το link (κουμπί από κάτω).</li><li>Άνοιξέ το σε υπολογιστή, συνδεδεμένος με τον ίδιο λογαριασμό Google.</li><li>Πάτα <b>Προσθήκη</b>. Έτοιμο!</li></ol>' +
      '<a class="btn" href="' + mail + '" style="width:100%;margin-top:18px">✉️ Στείλε μου το link</a>' +
      '<button class="btn ghost" data-act="copyics2" style="width:100%;margin-top:10px">Αντιγραφή link</button>' +
      '<button class="btn ghost" data-act="icsall" style="width:100%;margin-top:10px">Ή πρόσθεσε τώρα τις επόμενες δράσεις (χωρίς συγχρονισμό)</button></div>';
    bg.addEventListener('click', function (e) {
      if (e.target === bg) closeSheet(bg);
      if (e.target.getAttribute && e.target.getAttribute('data-act') === 'copyics2') {
        if (navigator.clipboard) navigator.clipboard.writeText(GCAL_SUB).then(function () { toast('Το link αντιγράφηκε'); });
        else prompt('Link:', GCAL_SUB);
      }
    });
    document.body.appendChild(bg);
  }
  V.calendar = function (el) {
    var evs = calEvents(), today = new Date(); today.setHours(0, 0, 0, 0);
    var todayS = ymd(today);
    if (!S.calMonth) {
      var next = evs.filter(function (e) { return e.date >= todayS; })[0];
      var base = next ? new Date(next.date + 'T12:00:00') : today;
      S.calMonth = new Date(base.getFullYear(), base.getMonth(), 1);
    }
    var y = S.calMonth.getFullYear(), mo = S.calMonth.getMonth();
    var byDay = {};
    evs.forEach(function (e) { (byDay[e.date] = byDay[e.date] || []).push(e); });
    var first = new Date(y, mo, 1), lead = (first.getDay() + 6) % 7, days = new Date(y, mo + 1, 0).getDate();
    var cells = '';
    for (var i = 0; i < lead; i++) cells += '<span class="cd blank"></span>';
    for (var d = 1; d <= days; d++) {
      var ds = y + '-' + ('0' + (mo + 1)).slice(-2) + '-' + ('0' + d).slice(-2), has = byDay[ds];
      cells += '<button class="cd' + (has ? ' ev' : '') + (ds === todayS ? ' today' : '') + (ds === S.calDay ? ' sel' : '') + (ds < todayS ? ' past' : '') +
        '" data-act="calday" data-d="' + ds + '"><span>' + d + '</span>' + (has ? '<i></i>' : '') + '</button>';
    }
    var monthKey = y + '-' + ('0' + (mo + 1)).slice(-2);
    var list = evs.filter(function (e) { return S.calDay ? e.date === S.calDay : (e.date.slice(0, 7) === monthKey && e.date >= todayS); });
    var upcoming = evs.filter(function (e) { return e.date >= todayS; });
    var waiting = !S.feed && !S.feedTried;
    el.innerHTML = headerHTML() +
      '<div class="bigtitle"><span class="lbl">Synergia Calendar</span><h1>Ημερολόγιο δράσεων</h1><p>Όλες οι εκδηλώσεις και οι δράσεις μας σε ένα σημείο.</p></div>' +
      '<div class="calcard"><div class="calhead"><button class="iconbtn" data-act="calnav" data-n="-1" aria-label="Προηγούμενος μήνας"><svg><use href="#i-back"/></svg></button>' +
      '<b>' + MONTHS[mo] + ' ' + y + '</b><button class="iconbtn" data-act="calnav" data-n="1" aria-label="Επόμενος μήνας"><svg style="transform:rotate(180deg)"><use href="#i-back"/></svg></button></div>' +
      '<div class="calgrid wk"><span>Δε</span><span>Τρ</span><span>Τε</span><span>Πε</span><span>Πα</span><span>Σα</span><span>Κυ</span></div>' +
      '<div class="calgrid">' + cells + '</div></div>' +
      '<div class="sect"><h3>' + (S.calDay ? esc(new Intl.DateTimeFormat('el-GR', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(S.calDay + 'T12:00:00'))) : 'Τον ' + MONTHS[mo].replace(/ος$/, 'ο').replace(/ης$/, 'η')) + '</h3>' +
      (S.calDay ? '<button data-act="calall">Όλος ο μήνας</button>' : '') + '</div>' +
      (waiting ? '<div style="padding:0 var(--pad)"><div class="skel" style="height:90px;border-radius:18px"></div></div>' :
        list.length ? list.map(calItemHTML).join('') :
        '<div class="calempty">' + (S.calDay ? 'Καμία δράση αυτή τη μέρα.' : 'Καμία δράση αυτόν τον μήνα.') +
          (upcoming[0] && !S.calDay ? ' Επόμενη: <a href="#/calendar" data-act="calgo" data-d="' + upcoming[0].date + '">' + esc(upcoming[0].title) + '</a>' : '') + '</div>') +
      '<div class="sync"><div class="synctop"><svg class="ic"><use href="#i-cal"/></svg><div><b>Συγχρόνισε το ημερολόγιό σου</b><span>Οι δράσεις της Synergia θα εμφανίζονται αυτόματα στο ημερολόγιο του κινητού σου — και κάθε νέα μπαίνει μόνη της.</span></div></div>' +
      (isAndroid ?
        '<div class="syncbtns"><button class="btn light" data-act="syncandroid">Συγχρονισμός</button><button class="btn light" data-act="icsall">Προσθήκη όλων τώρα</button></div>' :
        '<div class="syncbtns"><a class="btn light" href="' + GCAL_SUB + '" target="_blank" rel="noopener">Google Calendar</a>' +
        '<a class="btn light" href="' + ICS_WEBCAL + '">iPhone / Apple</a></div>') +
      (PUSH.on ? '' : '<button class="synccopy" data-act="push" style="text-decoration:none;margin-top:14px">🔔 Θέλω και ειδοποιήσεις στο κινητό</button>') +
      '<button class="synccopy" data-act="copyics">Outlook ή άλλο; Αντιγραφή link ημερολογίου</button></div>';
  };

  /* ================= εκδηλώσεις: οδηγίες και ημερολόγιο ================= */
  function evFormId(e) {
    var id = String((e && e.id) || '');
    if (e.kind === 'form') id = id.replace(/^f/, ''); else if (e.kind) return '';
    return /^[a-z0-9]{4,16}$/.test(id) ? id : '';
  }
  /* iPhone: αρχείο .ics από τον server → ανοίγει κατευθείαν το «Προσθήκη στο ημερολόγιο» της Apple.
   * Αλλού: Google Calendar. */
  function calLinkHTML(e, cls, label) {
    var fid = evFormId(e), ic = '<svg class="ic"><use href="#i-cal"/></svg>';
    if (isIOS && fid) return '<a class="' + cls + '" href="' + esc(CFG.stats + '?ics=' + fid) + '" target="_blank" rel="noopener">' + ic + label + '</a>';
    if (isIOS) return '<button class="' + cls + '" data-act="evics" data-k="' + esc(e.id) + '">' + ic + label + '</button>';
    return '<a class="' + cls + '" href="' + esc(gcalTemplate(e)) + '" target="_blank" rel="noopener">' + ic + label + '</a>';
  }
  function dirBtnHTML(e, cls) {
    return e.place ? '<button class="' + cls + '" data-act="evdir" data-place="' + esc(e.place) + '"><svg class="ic"><use href="#i-pin"/></svg>Οδηγίες</button>' : '';
  }
  function dirOpen(place) {
    var q = encodeURIComponent(place), g = 'https://www.google.com/maps/dir/?api=1&destination=' + q;
    if (!isIOS) { window.open(g, '_blank', 'noopener'); return; }
    var bg = document.createElement('div'); bg.className = 'sheetbg';
    bg.innerHTML = '<div class="sheet dirsheet"><div class="grab"></div><h3>Οδηγίες</h3><p class="dir-place">' + esc(place) + '</p>' +
      '<a class="btn" href="https://maps.apple.com/?daddr=' + q + '" target="_blank" rel="noopener">Apple Χάρτες</a>' +
      '<a class="btn ghost" href="' + esc(g) + '" target="_blank" rel="noopener">Google Maps</a></div>';
    bg.addEventListener('click', function (ev) { if (ev.target === bg || (ev.target.closest && ev.target.closest('a'))) closeSheet(bg); });
    document.body.appendChild(bg);
  }
  function calItemHTML(e) {
    var dd = new Date(e.date + 'T12:00:00');
    return '<div class="calitem' + (e.kind === 'extra' ? ' alt' : '') + '"><div class="datebox"><b>' + dd.getDate() + '</b><span>' + esc(monthShort(e.date)) + '</span></div>' +
      '<div class="bd"><span class="lbl">' + (e.kind === 'form' ? 'Εκδήλωση' : 'Δράση') + '</span><b>' + esc(e.title) + '</b>' +
      '<small>' + esc([new Intl.DateTimeFormat('el-GR', { weekday: 'long' }).format(dd), e.time || 'Όλη μέρα', e.place].filter(Boolean).join(' · ')) + '</small>' +
      '<div class="calacts">' + (e.link ? '<a class="btn small" href="' + esc(e.link) + '" target="_blank" rel="noopener">Εγγραφή</a>' : '') +
      calLinkHTML(e, 'btn small ghost', 'Στο ημερολόγιο') + dirBtnHTML(e, 'btn small ghost') + '</div></div></div>';
  }

  V.saved = function (el) {
    var list = saved.map(function (x) {
      if (!S.byId[x.id] && x.snap) { try { addPosts([x.snap]); } catch (e) {} }
      return S.byId[x.id];
    }).filter(Boolean);
    el.innerHTML = headerHTML() + '<div class="bigtitle"><span class="lbl">Η λίστα σου</span><h1>Αποθηκευμένα</h1><p>' +
      (list.length ? list.length + (list.length === 1 ? ' άρθρο' : ' άρθρα') + ' για να τα διαβάσεις όποτε θες, και χωρίς internet.' : 'Κράτα άρθρα για αργότερα.') + '</p></div>' +
      (list.length ? list.map(function (p) {
        return rowHTML(p).replace('<a class="row"', '<a class="row has-x"').replace(/<\/a>$/, '<button class="unsave" data-act="unsave" data-id="' + p.id + '" aria-label="Αφαίρεση"><svg class="ic"><use href="#i-bmf"/></svg></button></a>');
      }).join('') :
        '<div class="empty"><b>Δεν έχεις αποθηκεύσει κάτι ακόμα</b>Πάτα το <svg class="ic" style="display:inline;vertical-align:-4px;width:18px;height:18px;color:var(--navy)"><use href="#i-bm"/></svg> πάνω δεξιά σε ένα άρθρο για να το κρατήσεις εδώ.<br><a class="btn" href="#/">Δες τα άρθρα</a></div>');
  };

  V.events = function (el) {
    var evs = upcomingEvents();
    var waiting = !S.feed && !S.feedTried;
    el.innerHTML = headerHTML() + '<div class="bigtitle"><span class="lbl">Ημερολόγιο</span><h1>Εκδηλώσεις</h1><p>Οι επόμενες εκδηλώσεις της Synergia. Κάνε εγγραφή σε λίγα δευτερόλεπτα.</p></div>' +
      (waiting ? '<div style="padding:12px var(--pad)"><div class="skel" style="height:220px;border-radius:20px"></div></div>' :
        evs.length ? evs.map(function (e, i) {
          var long = e.desc && e.desc.length > 220;
          return '<div class="evcard"><div class="top"><div class="datebox"><b>' + esc(dayNum(e.date)) + '</b><span>' + esc(monthShort(e.date)) + '</span></div>' +
            '<div><span class="lbl">' + (i === 0 ? 'Επόμενη εκδήλωση' : 'Εκδήλωση') + '</span><h3>' + esc(e.title) + '</h3></div></div>' +
            '<div class="info">' + (e.date ? '<div><svg class="ic"><use href="#i-cal"/></svg><span>' + esc(eventDateLong(e.date)) + '</span></div>' : '') +
            (e.time ? '<div><svg class="ic"><use href="#i-clock"/></svg><span>' + esc(e.time) + '</span></div>' : '') +
            (e.place ? '<div><svg class="ic"><use href="#i-pin"/></svg><a href="https://maps.google.com/?q=' + encodeURIComponent(e.place) + '" target="_blank" rel="noopener" style="text-decoration:underline;text-underline-offset:3px">' + esc(e.place) + '</a></div>' : '') + '</div>' +
            (e.desc ? '<div class="desc' + (long ? ' clamp' : '') + '">' + esc(e.desc) + '</div>' + (long ? '<button style="padding:6px 16px 0;color:var(--royal);font:600 13px var(--sans)" data-act="more">Περισσότερα</button>' : '') : '') +
            (e.place || e.date ? '<div class="evtools">' + dirBtnHTML(e, 'evtool') + (e.date ? calLinkHTML(e, 'evtool', 'Στο ημερολόγιο') : '') + '</div>' : '') +
            '<div class="acts">' + (e.link ? '<a class="btn" href="' + esc(e.link) + '" target="_blank" rel="noopener">Εγγραφή</a>' : '') +
            '<button class="btn ghost" data-act="shareev" data-i="' + i + '" style="flex:0 0 auto;width:48px;padding:0" aria-label="Κοινοποίηση"><svg class="ic"><use href="#i-share"/></svg></button></div></div>';
        }).join('') :
        '<div class="empty"><b>Δεν υπάρχουν ανοιχτές εγγραφές</b>Μόλις ανακοινωθεί η επόμενη εκδήλωση θα τη βρεις εδώ.<br><a class="btn" href="' + CFG.site + '" target="_blank" rel="noopener">synergia.org.gr</a></div>');
  };


  /* ================= Story (εικόνα 1080×1920 για Instagram / WhatsApp) ================= */
  function loadImg(url, cors, ms) {
    return new Promise(function (res) {
      if (!url) return res(null);
      var im = new Image(), done = false;
      var fin = function (v) { if (!done) { done = true; res(v); } };
      if (cors) im.crossOrigin = 'anonymous';
      im.onload = function () { fin(im.naturalWidth ? im : null); }; im.onerror = function () { fin(null); };
      setTimeout(function () { fin(null); }, ms || 7000);
      im.src = url;
    });
  }
  // Η φωτογραφία χρειάζεται CORS για να μπει στον καμβά· δοκιμάζουμε διαδοχικά διαδρομές
  function loadImgForCanvas(url) {
    if (!url) return Promise.resolve(null);
    var bare = url.replace(/^https?:\/\//, '');
    var tries = [
      ['direct', url + (url.indexOf('?') < 0 ? '?' : '&') + 'cors=1'],
      ['wpcom', 'https://i0.wp.com/' + bare + (bare.indexOf('?') < 0 ? '?' : '&') + 'w=1200'],
      ['wsrv', 'https://wsrv.nl/?url=' + encodeURIComponent(bare) + '&w=1200&output=jpg&q=85'],
      ['statically', 'https://cdn.statically.io/img/' + bare],
      ['corsproxy', 'https://corsproxy.io/?url=' + encodeURIComponent(url)]
    ];
    var i = 0;
    return (function next() {
      if (i >= tries.length) { plog('story img: all failed'); return Promise.resolve(null); }
      var t = tries[i++];
      return loadImg(t[1], true, 3500).then(function (im) {
        if (!im) { plog('story img: ' + t[0] + ' failed'); return next(); }
        try { var c = document.createElement('canvas'); c.width = c.height = 2; c.getContext('2d').drawImage(im, 0, 0, 2, 2); c.getContext('2d').getImageData(0, 0, 1, 1); }
        catch (e) { plog('story img: ' + t[0] + ' tainted'); return next(); }
        plog('story img: ' + t[0] + ' OK'); return im;
      });
    })();
  }
  function rr(ctx, x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function drawCover(ctx, im, x, y, w, h, fx, fy) {
    var r = Math.max(w / im.naturalWidth, h / im.naturalHeight), sw = w / r, sh = h / r;
    var sx = (im.naturalWidth - sw) * fx, sy = (im.naturalHeight - sh) * fy;
    ctx.drawImage(im, sx, sy, sw, sh, x, y, w, h);
  }
  function wrapLines(ctx, text, maxW, maxLines) {
    var words = String(text).split(/\s+/), lines = [], cur = '';
    words.forEach(function (w) {
      var t = cur ? cur + ' ' + w : w;
      if (ctx.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t;
    });
    if (cur) lines.push(cur);
    if (lines.length > maxLines) { lines = lines.slice(0, maxLines); lines[maxLines - 1] = lines[maxLines - 1].replace(/\s*\S*$/, '') + '…'; }
    return lines;
  }
  function makeStory(p) {
    var W = 1080, H = 1920, c = document.createElement('canvas'); c.width = W; c.height = H;
    var ctx = c.getContext('2d');
    var serif = '"Source Serif 4", Georgia, serif', sans = '"Inter", -apple-system, "Helvetica Neue", Roboto, Arial, sans-serif';
    var fp = (S.focal[p.id] || '50% 28%').split(' ').map(function (v) { return parseFloat(v) / 100; });
    var ls = function (v) { if (ctx.letterSpacing !== undefined) ctx.letterSpacing = v; };
    return Promise.all([
      loadImg('assets/logo.png', false),
      p.img ? loadImgForCanvas(p.img.full) : null,
      p.img && p.img.pair ? loadImgForCanvas(p.img.pair.full) : null,
      document.fonts && document.fonts.load ? Promise.all([document.fonts.load('700 80px "Source Serif 4"'), document.fonts.load('400 80px "Source Serif 4"'), document.fonts.load('600 34px "Inter"'), document.fonts.load('700 40px "Inter"')]).catch(function () {}) : null
    ]).then(function (r) {
      var logo = r[0], im = r[1], im2 = r[2];
      // 1) φωτογραφία σε όλο το φόντο
      if (im && im2) { drawCover(ctx, im, 0, 0, W / 2 - 3, H, .5, .2); drawCover(ctx, im2, W / 2 + 3, 0, W / 2 - 3, H, .5, .2); ctx.fillStyle = '#071d36'; ctx.fillRect(W / 2 - 3, 0, 6, H); }
      else if (im) drawCover(ctx, im, 0, 0, W, H, isNaN(fp[0]) ? .5 : fp[0], isNaN(fp[1]) ? .25 : Math.min(fp[1], .35));
      else {
        var g = ctx.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#04142a'); g.addColorStop(.6, '#071d36'); g.addColorStop(1, '#0b3057');
        ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      }
      // 2) σκίαση: πάνω για το λογότυπο, κάτω για τα κείμενα
      var gt = ctx.createLinearGradient(0, 0, 0, 380); gt.addColorStop(0, 'rgba(7,29,54,.75)'); gt.addColorStop(1, 'rgba(7,29,54,0)');
      ctx.fillStyle = gt; ctx.fillRect(0, 0, W, 380);
      var gb = ctx.createLinearGradient(0, H * .38, 0, H); gb.addColorStop(0, 'rgba(7,29,54,0)'); gb.addColorStop(.35, 'rgba(7,29,54,.72)'); gb.addColorStop(1, 'rgba(4,20,42,.97)');
      ctx.fillStyle = gb; ctx.fillRect(0, H * .38, W, H * .62);
      // χρυσή γραμμή κάτω
      ctx.fillStyle = '#c2a560'; ctx.fillRect(0, H - 12, W, 12);
      // 3) λογότυπο
      var y = 110;
      ctx.fillStyle = '#fff'; [44, 66, 88].forEach(function (h, i) { var x = 84 + i * 22; ctx.save(); ctx.translate(x, y + 96); ctx.transform(1, Math.tan(-25 * Math.PI / 180), 0, 1, 0, 0); ctx.fillRect(0, -h, 14, h); ctx.restore(); });
      ctx.fillStyle = '#fff'; ctx.font = '700 42px ' + sans; ls('6px'); ctx.fillText('SYNERGIA', 172, y + 50); ls('0px');
      ctx.fillStyle = 'rgba(255,255,255,.8)'; ctx.font = '400 26px ' + serif; ls('3px'); ctx.fillText('for good governance', 172, y + 88); ls('0px');
      // 4) κείμενα από κάτω προς τα πάνω
      var bottom = H - 140;
      // CTA
      ctx.font = '600 34px ' + sans; ls('0px');
      var cta = 'Διάβασε το άρθρο  →', cw = ctx.measureText(cta).width + 84;
      ctx.fillStyle = '#fff'; rr(ctx, 80, bottom - 96, cw, 96, 48); ctx.fill();
      ctx.fillStyle = '#071d36'; ctx.fillText(cta, 122, bottom - 36); ls('0px');
      ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.font = '500 30px ' + sans; ctx.fillText('synergia.org.gr', 80 + cw + 28, bottom - 36);
      // συγγραφέας
      var yy = bottom - 96 - 70;
      ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.font = '500 36px ' + sans;
      ctx.fillText(wrapLines(ctx, [p.author ? p.author.name : '', dLong(p.date)].filter(Boolean).join('  ·  '), W - 160, 1)[0], 80, yy);
      // τίτλος
      var fs = p.title.length > 95 ? 66 : p.title.length > 60 ? 76 : 88;
      ctx.font = '600 ' + fs + 'px ' + serif; ctx.fillStyle = '#fff'; ls(-Math.round(fs * .02) + 'px');
      var lines = wrapLines(ctx, p.title, W - 160, 5), lh = fs * 1.14;
      var ty = yy - 86 - lh * (lines.length - 1);
      ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 18;
      lines.forEach(function (l, i) { ctx.fillText(l, 80, ty + lh * i); });
      ctx.shadowBlur = 0; ls('0px');
      // ετικέτα θεματικής (chip)
      var cats = postCats(p).map(catName).filter(Boolean).join(' · ').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
      if (isPB(p)) cats = 'POLICY BRIEF' + (cats ? ' · ' + cats : '');
      ctx.font = '600 26px ' + sans; ls('5px');
      var chip = wrapLines(ctx, cats || 'ΑΡΘΡΟ', W - 220, 1)[0], chw = ctx.measureText(chip).width + 56;
      var cy = ty - fs - 40;
      ctx.fillStyle = '#c2a560'; rr(ctx, 80, cy - 50, chw, 66, 33); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.fillText(chip, 108, cy - 6); ls('0px');
      return new Promise(function (res, rej) {
        try { c.toBlob(function (b) { b ? res({ blob: b, dataUrl: c.toDataURL('image/jpeg', .9), photo: !!im || !p.img }) : rej(new Error('blob')); }, 'image/png'); } catch (e) { rej(e); }
      });
    });
  }
  // Εναλλακτικά: το Story ως σελίδα σε πλήρη οθόνη (με την κανονική φωτογραφία) για screenshot
  function storyFullscreen(p) {
    var cats = postCats(p).map(catName).filter(Boolean).join(' · ');
    if (isPB(p)) cats = 'Policy Brief' + (cats ? ' · ' + cats : '');
    var fp = S.focal[p.id] || '50% 25%';
    var photo = p.img ? (p.img.pair ?
      '<div class="sf-ph split"><img src="' + esc(p.img.pair ? p.img.full : '') + '"><img src="' + esc(p.img.pair.full) + '"></div>' :
      '<div class="sf-ph"><img src="' + esc(p.img.full) + '" style="object-position:' + esc(fp) + '"></div>') : '';
    var bg = document.createElement('div'); bg.className = 'storyfs';
    bg.innerHTML = photo + '<div class="sf-shade"></div><i class="sf-t1"></i><i class="sf-t2"></i>' +
      '<div class="sf-brand"><span class="logo-mark" aria-hidden="true"><i></i><i></i><i></i></span><div><b>SYNERGIA</b><small>for good governance</small></div></div>' +
      '<div class="sf-txt"><span class="sf-chip">' + esc(cats || 'Άρθρο') + '</span><h2>' + esc(p.title) + '</h2>' +
      '<div class="sf-meta">' + esc([p.author ? p.author.name : '', dLong(p.date)].filter(Boolean).join(' · ')) + '</div>' +
      '<div class="sf-cta"><span>Διάβασε το άρθρο →</span> synergia.org.gr</div></div>' +
      '<div class="sf-hint">Τράβηξε screenshot και μοιράσου το στο Story · πάτα για κλείσιμο</div>';
    var hint = function () { var h = bg.querySelector('.sf-hint'); if (h) h.style.opacity = 0; };
    setTimeout(hint, 2500);
    bg.addEventListener('click', function () { bg.remove(); });
    document.body.appendChild(bg);
  }
  function storyShare(p) {
    if (!p) return;
    toast('Φτιάχνω την εικόνα…');
    makeStory(p).then(function (out) {
      if (!out.photo) { storyFullscreen(p); return; }
      var file = new File([out.blob], 'synergia-' + p.id + '.png', { type: 'image/png' });
      var canFiles = !!(navigator.canShare && navigator.canShare({ files: [file] }));
      var bg = document.createElement('div'); bg.className = 'sheetbg';
      bg.innerHTML = '<div class="sheet storysheet"><div class="grab"></div><img src="' + out.dataUrl + '" alt="Story Synergia">' +
        (canFiles ? '<button class="btn" data-x="share">Κοινοποίηση σε Story</button>' +
          '<button class="btn ghost" data-x="save">Αποθήκευση στο κινητό</button>' :
          '<a class="btn" href="' + out.dataUrl + '" download="synergia-' + p.id + '.jpg">Αποθήκευση εικόνας</a>') +
        '<p>' + (canFiles ? 'Για αποθήκευση διάλεξε «Αποθήκευση εικόνας» ή «Gallery/Φωτογραφίες» στη λίστα. ' : '') +
        'Μπορείς επίσης να κρατήσεις πατημένη την εικόνα → «Λήψη εικόνας». Στο Instagram πρόσθεσε το αυτοκόλλητο «Link».</p>' +
        '<button class="btn ghost" data-x="copy">Αντιγραφή link άρθρου</button></div>';
      bg.addEventListener('click', function (e) {
        var x = e.target.getAttribute && e.target.getAttribute('data-x');
        if (e.target === bg) closeSheet(bg);
        else if (x === 'share') navigator.share({ files: [file], title: p.title, text: p.title + ' — ' + p.link }).catch(function () {});
        else if (x === 'save') navigator.share({ files: [file], title: p.title }).catch(function () {});
        else if (x === 'copy') {
          if (navigator.clipboard) navigator.clipboard.writeText(p.link).then(function () { toast('Το link αντιγράφηκε'); });
          else prompt('Link:', p.link);
        }
      });
      document.body.appendChild(bg);
    }).catch(function (e) { console.warn(e); toast('Δεν μπόρεσα να φτιάξω την εικόνα — δοκίμασε ξανά'); });
  }

  /* ================= ειδοποιήσεις (OneSignal) ================= */
  var PUSH = { ready: false, supported: false, on: false, log: [] };
  function plog(m) { PUSH.log.push(new Date().toTimeString().slice(0, 8) + ' ' + m); var d = document.getElementById('dbg'); if (d) dbgRender(); }
  function dbgRender() {
    var d = document.getElementById('dbg'); if (!d) return;
    var sub = {};
    try { sub = { id: OneSignal.User.PushSubscription.id, optedIn: OneSignal.User.PushSubscription.optedIn, token: !!OneSignal.User.PushSubscription.token }; } catch (e) { sub = { err: String(e) }; }
    d.textContent = 'perm=' + (typeof Notification !== 'undefined' ? Notification.permission : 'n/a') + ' ready=' + PUSH.ready + ' on=' + PUSH.on +
      ' standalone=' + isStandalone() + '\nsub=' + JSON.stringify(sub) + '\nUA=' + navigator.userAgent.slice(0, 90) + '\n' + PUSH.log.join('\n');
  }
  if (/[?&]debug/.test(location.search)) {
    window.addEventListener('load', function () {
      var d = document.createElement('pre'); d.id = 'dbg';
      d.style.cssText = 'position:fixed;left:6px;right:6px;top:6px;z-index:99;background:#111;color:#0f0;font:11px/1.35 monospace;padding:8px;border-radius:8px;max-height:45vh;overflow:auto;white-space:pre-wrap;opacity:.92';
      document.body.appendChild(d); dbgRender(); setInterval(dbgRender, 1500);
    });
    window.addEventListener('error', function (e) { plog('JS error: ' + e.message); });
    window.addEventListener('unhandledrejection', function (e) { plog('Promise: ' + (e.reason && (e.reason.message || e.reason))); });
  }
  window.OneSignalDeferred = window.OneSignalDeferred || [];
  if (location.protocol === 'https:') {
    OneSignalDeferred.push(function (OneSignal) {
      var base = location.pathname.replace(/[^/]*$/, ''); // /Synergia-app/
      return OneSignal.init({
        appId: CFG.onesignal,
        serviceWorkerPath: base.replace(/^\//, '') + 'push/onesignal/OneSignalSDKWorker.js',
        serviceWorkerParam: { scope: base + 'push/onesignal/' },
        notifyButton: { enable: false },
        promptOptions: { slidedown: { prompts: [] } },
        welcomeNotification: { title: 'Synergia', message: 'Τέλεια! Θα μαθαίνεις πρώτος για νέα άρθρα και εκδηλώσεις.' }
      }).catch(function (e) { plog('init ERROR: ' + (e && (e.message || e))); }).then(function () {
        plog('init done');
        PUSH.ready = true;
        try {
          PUSH.supported = OneSignal.Notifications.isPushSupported();
          var ps = OneSignal.User.PushSubscription;
          PUSH.on = !!(ps.optedIn && ps.token && Notification.permission === 'granted');
          ps.addEventListener('change', function (ev) { PUSH.on = !!(ev.current && ev.current.optedIn && ev.current.token); pushUI(); });
        } catch (e) { plog('state ERROR: ' + e); }
        pushUI();
      });
    });
  }
  function pushCardHTML() {
    var px = load('syn_push_x');
    if (PUSH.on || (px && Date.now() - (px > 1 ? px : 0) < 7 * 864e5)) return ''; // το Χ την κρύβει για 7 μέρες
    var canPush = 'serviceWorker' in navigator && 'PushManager' in window && typeof Notification !== 'undefined';
    if (canPush && Notification.permission === 'granted' && !PUSH.ready) return ''; // περιμένουμε το OneSignal
    if (!canPush && !(isIOS && !isStandalone())) return '';
    return '<div class="pushcard" id="pushcard"><span class="bell"><svg class="ic"><use href="#i-bell"/></svg></span>' +
      '<div class="bd"><b>Μάθε πρώτος τα νέα της Synergia</b>Ειδοποίηση για νέα άρθρα, επεισόδια και εκδηλώσεις.</div>' +
      '<button class="btn small" data-act="push">Ενεργοποίηση</button><button class="x" data-act="pushx" aria-label="Κλείσιμο"><svg class="ic" style="width:16px;height:16px"><use href="#i-close"/></svg></button></div>';
  }
  function pushUI() {
    var c = $('#pushcard');
    if (c && PUSH.on) c.remove();
    if (!c && S.route && S.route.name === 'home' && !PUSH.on) {
      var ch = $('#chips'), html = pushCardHTML();
      if (ch && html) ch.insertAdjacentHTML('beforebegin', html);
    }
    Array.prototype.forEach.call(document.querySelectorAll('[data-act=push]'), function (b) { if (PUSH.on) b.textContent = 'Ενεργές ✓'; });
  }
  function pushEnable() {
    if (isIOS && !isStandalone()) { iosSheet(true); return; }
    if (typeof Notification === 'undefined' || !('serviceWorker' in navigator)) { toast('Ο browser σου δεν υποστηρίζει ειδοποιήσεις'); return; }
    if (Notification.permission === 'denied') {
      toast('Οι ειδοποιήσεις είναι μπλοκαρισμένες — άνοιξέ τες από τις ρυθμίσεις του κινητού για αυτή τη σελίδα'); return;
    }
    // Το αίτημα άδειας πρέπει να γίνει αμέσως μέσα στο πάτημα (αλλιώς το iPhone/Safari το αγνοεί)
    var ask = Notification.permission === 'granted' ? Promise.resolve('granted') : new Promise(function (res) {
      try { var r = Notification.requestPermission(res); if (r && r.then) r.then(res); } catch (e) { res('default'); }
    });
    ask.then(function (perm) {
      plog('permission: ' + perm);
      if (perm !== 'granted') {
        toast(perm === 'denied' ? 'Δεν δόθηκε άδεια — μπορείς να την αλλάξεις από τις ρυθμίσεις' : 'Δεν ενεργοποιήθηκαν οι ειδοποιήσεις');
        return;
      }
      var pc = $('#pushcard'); if (pc) pc.remove();
      toast('Μια στιγμή…');
      var done = false;
      
      plog('permission granted, optIn…');
      OneSignalDeferred.push(function (OneSignal) {
        plog('deferred running');
        return OneSignal.User.PushSubscription.optIn().then(function () {
          plog('optIn resolved id=' + OneSignal.User.PushSubscription.id);
          // ο κωδικός συσκευής (token) μπορεί να αργήσει μερικά δευτερόλεπτα
          var t0 = Date.now();
          (function waitToken() {
            var ps = OneSignal.User.PushSubscription;
            if (ps.token) {
              PUSH.on = true; plog('token OK id=' + ps.id); ST.pu++;
              if (!done) toast('Οι ειδοποιήσεις ενεργοποιήθηκαν 🔔');
              done = true; pushUI(); return;
            }
            if (!done && Date.now() - t0 > 6000) { done = true; toast('Ολοκληρώνεται… θα ενεργοποιηθούν σε λίγα δευτερόλεπτα 🔔'); }
            if (Date.now() - t0 > 120000) { plog('no token after 120s'); return; } // συνεχίζει σιωπηλά στο παρασκήνιο
            setTimeout(waitToken, 1000);
          })();
        }).catch(function (e) { done = true; plog('optIn ERROR: ' + (e && (e.message || e))); toast('Δεν ολοκληρώθηκε — πάτα ξανά «Ενεργοποίηση» σε λίγο'); });
      });
    });
  }

  /* ================= install (PWA) ================= */
  var isStandalone = function () { return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true; };
  var isAndroid = /android/i.test(navigator.userAgent);
  var isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  /* ================= ανώνυμα στατιστικά =================
   * Μόνο αθροίσματα της επίσκεψης (ανοίγματα, προβολές άρθρων, ενεργοποίηση ειδοποιήσεων).
   * Χωρίς cookies, χωρίς τίποτα αποθηκευμένο στη συσκευή, χωρίς αναγνωριστικά. */
  var ST = { o: 0, s: 0, pu: 0, a: {}, n: 0 }, stHidden = 0;
  function statOpen() { ST.o++; if (isStandalone()) ST.s++; }
  function statArticle(id) { if (ST && /^\d{1,9}$/.test(String(id))) { ST.a[id] = (ST.a[id] || 0) + 1; ST.n++; } }
  function statFlush() {
    if (!ST || (!ST.o && !ST.pu && !ST.n)) return;
    var body = JSON.stringify({ action: 'stat', d: { o: ST.o, s: ST.s, pu: ST.pu, a: ST.a } });
    ST = { o: 0, s: 0, pu: 0, a: {}, n: 0 };
    try { if (navigator.sendBeacon && navigator.sendBeacon(CFG.stats, new Blob([body], { type: 'text/plain;charset=UTF-8' }))) return; } catch (e) { /* — */ }
    try { fetch(CFG.stats, { method: 'POST', body: body, mode: 'no-cors', keepalive: true, credentials: 'omit', headers: { 'Content-Type': 'text/plain;charset=UTF-8' } }).catch(function () {}); } catch (e) { /* — */ }
  }
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') { stHidden = Date.now(); statFlush(); }
    else if (stHidden && Date.now() - stHidden > 30 * 60000) statOpen();
  });
  window.addEventListener('pagehide', statFlush);
  statOpen();
  function installCardHTML() {
    if (isStandalone() || load('syn_install_x')) return '';
    if (!S.deferredInstall && !isIOS) return '';
    return '<div class="install" id="install"><img src="icons/icon-192.png" alt=""><div class="bd"><b>Βάλε τη Synergia στο κινητό σου</b>Ένα πάτημα από την αρχική οθόνη, χωρίς App Store.</div>' +
      '<button class="btn small" data-act="install">Προσθήκη</button><button class="x" data-act="installx" aria-label="Κλείσιμο"><svg class="ic" style="width:16px;height:16px"><use href="#i-close"/></svg></button></div>';
  }
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault(); S.deferredInstall = e;
    if (S.route && S.route.name === 'home' && !$('#install')) {
      var ch = $('#chips'); if (ch) ch.insertAdjacentHTML('beforebegin', installCardHTML());
    }
  });
  window.addEventListener('appinstalled', function () { var c = $('#install'); if (c) c.remove(); toast('Εγκαταστάθηκε!'); });
  /* Οδηγός εγκατάστασης για iPhone: βήματα ανάλογα με τον browser
   * (Safari 26+ με τις τρεις τελείες, παλιότερο Safari, Chrome/άλλος browser, browser μέσα σε Instagram/Facebook κ.λπ.) */
  function iosSheet(forPush) {
    var UA = navigator.userAgent;
    var inApp = /FBAN|FBAV|FB_IAB|Instagram|LinkedInApp|Line\/|Twitter|MicroMessenger|GSA\/|Snapchat|TikTok|musical_ly/i.test(UA);
    var other = !inApp && /CriOS|EdgiOS|FxiOS|OPiOS|DuckDuckGo/i.test(UA);
    var sv = Number((UA.match(/Version\/(\d+)/) || [])[1] || 0);
    var mode = inApp ? 'inapp' : other ? 'other' : sv >= 26 ? 'new' : 'old';
    var G = {
      share: '<svg viewBox="0 0 24 24"><path d="M12 3.5v11M8 7.5l4-4 4 4"/><path d="M8.5 10.5H7a1.5 1.5 0 0 0-1.5 1.5v7A1.5 1.5 0 0 0 7 20.5h10a1.5 1.5 0 0 0 1.5-1.5v-7a1.5 1.5 0 0 0-1.5-1.5h-1.5"/></svg>',
      dots: '<svg viewBox="0 0 24 24" class="fill"><circle cx="5.5" cy="12" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="18.5" cy="12" r="1.9"/></svg>',
      add: '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8.5v7M8.5 12h7"/></svg>',
      safari: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/></svg>',
      ok: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
      tog: '<span class="ig-tog"><i></i></span>',
      back: '<svg viewBox="0 0 24 24"><path d="M14.5 6l-6 6 6 6"/></svg>',
      book: '<svg viewBox="0 0 24 24"><path d="M12 6.5c-2-1.4-4.6-1.8-7.5-1.5v13c2.9-.3 5.5.1 7.5 1.5 2-1.4 4.6-1.8 7.5-1.5V5c-2.9-.3-5.5.1-7.5 1.5zM12 6.5v13"/></svg>',
      tabs: '<svg viewBox="0 0 24 24"><rect x="4" y="7" width="12" height="12" rx="2"/><path d="M8 4h10a2 2 0 0 1 2 2v10"/></svg>'
    };
    var host = location.host;
    var mock = {
      'new': '<div class="ig-mock bottom"><span class="b">' + G.back + '</span><span class="addr">' + esc(host) + '</span><span class="b hl">' + G.dots + '</span></div>',
      'old': '<div class="ig-mock bottom tb"><span class="b">' + G.back + '</span><span class="b dim">' + G.back.replace('M14.5 6l-6 6 6 6', 'M9.5 6l6 6-6 6') + '</span><span class="b hl">' + G.share + '</span><span class="b">' + G.book + '</span><span class="b">' + G.tabs + '</span></div>',
      'other': '<div class="ig-mock top"><span class="addr">' + esc(host) + '</span><span class="b hl">' + G.share + '</span></div>',
      'inapp': '<div class="ig-mock top"><span class="addr">' + esc(host) + '</span><span class="b hl">' + G.dots + '</span></div>'
    }[mode];
    var where = { 'new': 'κάτω, στη γραμμή του Safari', 'old': 'κάτω, στη μέση της γραμμής του Safari', 'other': 'πάνω, στη γραμμή διεύθυνσης', 'inapp': 'πάνω δεξιά' }[mode];
    var steps = {
      'new': [[G.dots, 'Πάτα τις <b>τρεις τελείες</b> δίπλα στη διεύθυνση.'], [G.share, 'Διάλεξε <b>Κοινοποίηση</b>.'],
        [G.add, 'Κύλισε λίγο και πάτα <b>Προσθήκη στην οθόνη Αφετηρίας</b>.'], [G.tog, 'Άφησε ενεργό το <b>Άνοιγμα ως εφαρμογή Ιστού</b> και πάτα <b>Προσθήκη</b>.']],
      'old': [[G.share, 'Πάτα το κουμπί <b>Κοινοποίηση</b>.'], [G.add, 'Κύλισε λίγο και πάτα <b>Προσθήκη στην οθόνη Αφετηρίας</b>.'], [G.ok, 'Πάτα <b>Προσθήκη</b> πάνω δεξιά. Έτοιμο!']],
      'other': [[G.share, 'Πάτα το κουμπί <b>Κοινοποίηση</b> στη γραμμή διεύθυνσης ή στο μενού του browser.'], [G.add, 'Διάλεξε <b>Προσθήκη στην οθόνη Αφετηρίας</b>.'], [G.ok, 'Πάτα <b>Προσθήκη</b>. Έτοιμο!']],
      'inapp': [[G.dots, 'Πάτα τις <b>τελείες</b> πάνω δεξιά και διάλεξε <b>Άνοιγμα στο Safari</b> (ή αντίγραψε το link και άνοιξέ το εκεί).'],
        [G.safari, 'Στο Safari: <b>Κοινοποίηση</b> → <b>Προσθήκη στην οθόνη Αφετηρίας</b>.']]
    }[mode];
    var bg = document.createElement('div'); bg.className = 'sheetbg';
    bg.innerHTML = '<div class="sheet igsheet"><div class="grab"></div>' +
      '<h3>' + (mode === 'inapp' ? 'Άνοιξε τη Synergia στο Safari' : 'Βάλε τη Synergia στην αρχική οθόνη') + '</h3>' +
      '<p class="ig-lead">' + (forPush ? 'Στο iPhone οι ειδοποιήσεις λειτουργούν μόνο όταν η εφαρμογή είναι στην αρχική οθόνη. Κάν\' το μία φορά, άνοιξε τη Synergia από το εικονίδιο και πάτα ξανά «Ενεργοποίηση».' :
        mode === 'inapp' ? 'Μέσα από αυτή την εφαρμογή το iPhone δεν επιτρέπει την προσθήκη στην αρχική οθόνη.' : 'Σε ένα λεπτό, χωρίς App Store. Μετά ανοίγει σαν κανονική εφαρμογή.') + '</p>' +
      mock + '<p class="ig-where">' + where + '</p>' +
      '<ol class="ig-steps">' + steps.map(function (st, i) {
        return '<li><span class="ig-ico">' + st[0] + '<em class="ig-n">' + (i + 1) + '</em></span><span class="ig-tx">' + st[1] + '</span></li>';
      }).join('') + '</ol>' +
      (mode === 'inapp' ? '<button class="btn ghost" data-ig="copy">Αντιγραφή link</button>' : '') +
      '<button class="btn" data-ig="ok">Κατάλαβα</button></div>';
    bg.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('[data-ig]') : null;
      if (e.target === bg || (b && b.getAttribute('data-ig') === 'ok')) { closeSheet(bg); return; }
      if (b && b.getAttribute('data-ig') === 'copy') {
        var url = location.href.split('#')[0];
        if (navigator.clipboard) navigator.clipboard.writeText(url).then(function () { toast('Το link αντιγράφηκε — άνοιξέ το στο Safari'); }, function () { prompt('Link:', url); });
        else prompt('Link:', url);
      }
    });
    document.body.appendChild(bg);
  }

  /* ================= router ================= */
  function parse() {
    var h = (location.hash || '#/').slice(1).split('/').filter(Boolean);
    switch (h[0]) {
      case 'a': return { name: 'article', arg: h[1], tab: null };
      case 'topics': return { name: 'topics', tab: 'topics' };
      case 't': return { name: 'topic', arg: h[1], tab: 'topics' };
      case 'search': return { name: 'search', arg: h.slice(1).join('/'), tab: null };
      case 'podcast': return { name: 'podcast', arg: h[1], tab: 'podcast' };
      case 'events': return { name: 'events', tab: 'events' };
      case 'saved': return { name: 'saved', tab: null };
      case 'manifesto': return { name: 'manifesto', tab: null };
      case 'purpose': return { name: 'purpose', tab: null };
      case 'about': return { name: 'about', tab: null, arg: h[1] };
      case 'calendar': return { name: 'calendar', tab: 'calendar', arg: h[1] };
      default: return { name: 'home', tab: 'home' };
    }
  }
  var navDepth = 0;
  function render(keepScroll) {
    var prev = S.route, r = parse(), el = $('#view');
    if (prev && !keepScroll) S.scroll[prevKey] = window.scrollY;
    S.route = r; prevKey = location.hash || '#/';
    if (r.name === 'article' && !keepScroll && !(prev && prev.name === 'article' && prev.arg === r.arg)) statArticle(r.arg);
    document.body.classList.toggle('reading', r.name === 'article');
    document.body.classList.toggle('nonav', !/^(home|topics|podcast|events|calendar)$/.test(r.name));
    el.classList.toggle('noNav', r.name === 'article');
    Array.prototype.forEach.call(document.querySelectorAll('.nav a'), function (a) { a.classList.toggle('on', a.getAttribute('data-tab') === r.tab); });
    if (r.name !== 'article') document.title = 'Synergia';
    if (homeObs) { homeObs.disconnect(); homeObs = null; }
    V.search.rerun = null;
    var y = keepScroll ? window.scrollY : (S.scroll[prevKey] || 0);
    var hs = $('#hdr'); if (hs) hs.innerHTML = '';
    V[r.name](el, r.arg);
    mpLayout();
    if (r.name === 'article') { y = keepScroll ? window.scrollY : 0; }
    if (r.name === 'home' && y > 0) { while (homeShown < homeList().length && document.body.scrollHeight < y + innerHeight * 2) renderHomeList(false); }
    window.scrollTo(0, y);
    setHeadH();
    onScroll();
    viewAnim(prev, r, keepScroll);
    if (S.onRendered && !keepScroll) { var f = S.onRendered; S.onRendered = null; f(); }
  }
  /* απαλή μετάβαση περιεχομένου: δεξιά/αριστερά ανάμεσα στις καρτέλες, σβήσιμο για άρθρα */
  var VORDER = ['home', 'topics', 'podcast', 'events', 'calendar', 'purpose', 'manifesto', 'about'];
  function viewAnim(prev, r, keep) {
    var el = $('#view'); if (!el || keep || !prev) return;
    if (S.swipeNav) { S.swipeNav = false; return; }
    if (prev.name === r.name && prev.arg === r.arg) return;
    var a = VORDER.indexOf(prev.name), b = VORDER.indexOf(r.name), cls;
    if (r.name === 'article' || prev.name === 'article') cls = 'vin-f';
    else if (a >= 0 && b >= 0) cls = b > a ? 'vin-r' : 'vin-l';
    else cls = 'vin-up';
    el.classList.remove('vin-r', 'vin-l', 'vin-up', 'vin-f'); void el.offsetWidth; el.classList.add(cls);
  }
  $('#view').addEventListener('animationend', function (e) { if (e.target === this) this.classList.remove('vin-r', 'vin-l', 'vin-up', 'vin-f'); });
  var prevKey = '';
  function rerenderSoft() { render(true); }
  function onData(full) {
    var r = S.route; if (!r) return;
    if (r.name === 'home') {
      if (full || !$('#hlist') || !$('#hlist').children.length || $('#hlist .skel') || $('#hlist .empty')) { if (full && window.scrollY > 200) { moreState(homeList()); return; } V.home($('#view')); }
      else moreState(homeList());
    } else if (r.name === 'search' && V.search.rerun) V.search.rerun();
    else if (r.name === 'topics' || r.name === 'topic') { if (window.scrollY < 50 || full) rerenderSoft(); }
    else if (r.name === 'article' && !$('#abody')) rerenderSoft();
  }

  /* ================= events ================= */
  window.addEventListener('hashchange', function () { navDepth++; render(); });
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-cat],[data-act],[data-back]');
    if (!t) return;
    if (t.hasAttribute('data-back')) {
      if (navDepth > 0) { e.preventDefault(); navDepth -= 2; history.back(); }
      return;
    }
    if (t.hasAttribute('data-cat')) {
      var dc = t.getAttribute('data-cat'); S.homeCat = dc === 'pb' ? 'pb' : Number(dc);
      Array.prototype.forEach.call(document.querySelectorAll('#chips .chip'), function (c) { c.classList.toggle('on', c === t); });
      t.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
      renderHomeList(true);
      return;
    }
    var act = t.getAttribute('data-act');
    if (act === 'retry') { S.error = false; S.done = false; loadAllPosts(); loadCats(); render(true); }
    else if (act === 'story') storyShare(S.byId[Number(t.getAttribute('data-id'))]);
    else if (act === 'author') { var ap = S.byId[Number(t.getAttribute('data-id'))]; if (ap && ap.author) openAuthor(ap.author.name); }
    else if (act === 'share') sharePost(S.byId[Number(t.getAttribute('data-id'))]);
    else if (act === 'shareev') {
      var ev = upcomingEvents()[Number(t.getAttribute('data-i'))];
      if (ev) shareThing(ev.title, 'Εγγραφή στην εκδήλωση της Synergia: ' + ev.title, ev.link);
    }
    else if (act === 'font') {
      var sizes = [17, 19, 21, 15], cur = Number(load('syn_fs')) || 17, nx = sizes[(sizes.indexOf(cur) + 1) % sizes.length];
      store('syn_fs', nx); document.documentElement.style.setProperty('--fs', nx + 'px'); toast('Μέγεθος γραμμάτων: ' + nx);
    }
    else if (act === 'more') { var d = t.previousElementSibling; d.classList.remove('clamp'); t.remove(); }
    else if (act === 'install') {
      if (S.deferredInstall) { S.deferredInstall.prompt(); S.deferredInstall.userChoice.then(function () { S.deferredInstall = null; }); }
      else iosSheet();
    }
    else if (act === 'save') {
      var on = toggleSaved(S.byId[Number(t.getAttribute('data-id'))]);
      t.classList.toggle('on', on); t.querySelector('use').setAttribute('href', on ? '#i-bmf' : '#i-bm');
    }
    else if (act === 'unsave') {
      e.preventDefault(); e.stopPropagation();
      var row = t.closest('.row'); toggleSaved(S.byId[Number(t.getAttribute('data-id'))]);
      row.style.transition = 'opacity .25s'; row.style.opacity = 0; setTimeout(function () { render(true); }, 250);
    }
    else if (act === 'calnav') { S.calDay = null; S.calMonth = new Date(S.calMonth.getFullYear(), S.calMonth.getMonth() + Number(t.getAttribute('data-n')), 1); render(true); }
    else if (act === 'calday') { var dd = t.getAttribute('data-d'); S.calDay = S.calDay === dd ? null : dd; render(true); }
    else if (act === 'calall') { S.calDay = null; render(true); }
    else if (act === 'calgo') { e.preventDefault(); var g = t.getAttribute('data-d'); S.calMonth = new Date(Number(g.slice(0, 4)), Number(g.slice(5, 7)) - 1, 1); S.calDay = g; render(true); }
    else if (act === 'icsall') downloadICS(calEvents().filter(function (x) { return x.date >= ymd(new Date()); }));
    else if (act === 'syncandroid') androidSyncSheet();
    else if (act === 'copyics') {
      var ok = function () { toast('Το link αντιγράφηκε — πρόσθεσέ το ως «ημερολόγιο από URL»'); };
      if (navigator.clipboard) navigator.clipboard.writeText(ICS_HTTP).then(ok, function () { prompt('Link ημερολογίου:', ICS_HTTP); });
      else prompt('Link ημερολογίου:', ICS_HTTP);
    }
    else if (act === 'theme') { var nt = isDark() ? 'light' : 'dark'; store('syn_theme', nt); setTheme(nt); }
    else if (act === 'push') pushEnable();
    else if (act === 'mpopen') { if (!S.route || S.route.name !== 'podcast') location.hash = '#/podcast'; }
    else if (act === 'mppp') mpToggle();
    else if (act === 'mpx') mpStop();
    else if (act === 'evdir') dirOpen(t.getAttribute('data-place') || '');
    else if (act === 'evics') {
      var k = t.getAttribute('data-k'), all = calEvents().concat(upcomingEvents());
      var one = all.filter(function (x) { return String(x.id) === k; })[0];
      if (one && one.date) downloadICS([one]);
    }
    else if (act === 'pushx') { store('syn_push_x', Date.now()); var pc = $('#pushcard'); if (pc) pc.remove(); }
    else if (act === 'installx') { store('syn_install_x', 1); var c = $('#install'); if (c) c.remove(); }
  });
  function shareThing(title, text, url) {
    if (navigator.share) { navigator.share({ title: title, text: text, url: url }).catch(function () {}); return; }
    var done = function () { toast('Το link αντιγράφηκε'); };
    if (navigator.clipboard) navigator.clipboard.writeText(url).then(done, function () { prompt('Αντίγραψε το link:', url); });
    else prompt('Αντίγραψε το link:', url);
  }
  function sharePost(p) { if (p) shareThing(p.title, p.title + ' — Synergia', p.link); }

  function onScroll() {
    var top = $('.art-top'); if (top) top.classList.toggle('solid', window.scrollY > 220);
    var pr = $('#prog'); if (!pr) return;
    var h = document.documentElement.scrollHeight - innerHeight;
    pr.style.width = (h > 0 ? Math.min(100, window.scrollY / h * 100) : 0) + '%';
  }
  var scrollRaf = 0;
  window.addEventListener('scroll', function () { if (!scrollRaf) scrollRaf = requestAnimationFrame(function () { scrollRaf = 0; onScroll(); }); }, { passive: true });
  window.addEventListener('offline', function () { toast('Εκτός σύνδεσης — βλέπεις όσα έχουν αποθηκευτεί'); });
  window.addEventListener('online', function () { toast('Συνδέθηκες ξανά'); if (!S.done || S.error) { S.done = false; loadAllPosts(); } });


  /* ================= εμπειρία χρήσης: αγγίγματα, scroll, φύλλα, εικόνες ================= */
  function closeSheet(bg) {
    if (!bg || bg.classList.contains('closing')) return;
    bg.classList.add('closing');
    setTimeout(function () { if (bg.parentNode) bg.remove(); }, 230);
  }
  /* πάτημα: οπτική ανταπόκριση μόνο όταν είναι πραγματικό πάτημα (όχι όταν κάνεις scroll) */
  (function () {
    var SEL = '.btn,.chip,.iconbtn,.glass,.roundbtn,.nav a,.topnav a,.row,.tile,.hero,.promo,.calitem,.mnext,.mem,.ep,.pdfcard,.book-cover,.cd,.mstrip,.sect a,.sect button,.share button,.share a,.rv figcaption a,.synccopy';
    var cur = null, timer = 0, x0 = 0, y0 = 0;
    function drop(el, ms) { setTimeout(function () { el.classList.remove('pressed'); }, ms); }
    function cancel() { clearTimeout(timer); timer = 0; if (cur) { cur.classList.remove('pressed'); cur = null; } }
    document.addEventListener('touchstart', function (e) {
      cancel();
      if (e.touches.length !== 1) return;
      var t = e.target.closest && e.target.closest(SEL); if (!t) return;
      cur = t; x0 = e.touches[0].clientX; y0 = e.touches[0].clientY;
      timer = setTimeout(function () { timer = 0; if (cur) cur.classList.add('pressed'); }, 55);
    }, { passive: true });
    document.addEventListener('touchmove', function (e) {
      if (!cur) return;
      var t = e.touches[0];
      if (Math.abs(t.clientX - x0) > 8 || Math.abs(t.clientY - y0) > 8) cancel();
    }, { passive: true });
    document.addEventListener('touchend', function () {
      if (!cur) return;
      var c = cur; cur = null;
      if (timer) { clearTimeout(timer); timer = 0; c.classList.add('pressed'); drop(c, 140); } else drop(c, 90);
    }, { passive: true });
    document.addEventListener('touchcancel', cancel, { passive: true });
    document.addEventListener('scroll', function () { if (cur) cancel(); }, { passive: true, capture: true });
  })();
  /* πάτημα στην καρτέλα που ήδη βλέπεις (ή στο λογότυπο): ομαλά πίσω στην κορυφή */
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('.nav a[data-tab], .topnav a[href^="#"], a.brand');
    if (!a) return;
    var h = a.getAttribute('href') || '', cur = location.hash || '#/';
    if (h === '#') h = '#/';
    if (h === cur) { e.preventDefault(); if (window.scrollY > 2) window.scrollTo({ top: 0, behavior: 'smooth' }); }
  }, true);
  /* φύλλα που ανοίγουν από κάτω: τα σέρνεις προς τα κάτω για να κλείσουν */
  (function () {
    var sh = null, bg = null, y0 = 0, x0 = 0, dy = 0, drag = false, lastY = 0, lastT = 0, v = 0;
    document.addEventListener('touchstart', function (e) {
      sh = null;
      if (e.touches.length !== 1) return;
      var s = e.target.closest && e.target.closest('.sheet');
      if (!s || e.target.closest('input,textarea,select')) return;
      sh = s; bg = s.parentNode; y0 = lastY = e.touches[0].clientY; x0 = e.touches[0].clientX; lastT = Date.now(); dy = 0; drag = false; v = 0;
    }, { passive: true });
    document.addEventListener('touchmove', function (e) {
      if (!sh) {
        if (e.target.classList && e.target.classList.contains('sheetbg')) e.preventDefault(); /* να μη σκρολάρει η σελίδα από πίσω */
        return;
      }
      var y = e.touches[0].clientY, d = y - y0, now = Date.now();
      if (!drag) {
        if (Math.abs(e.touches[0].clientX - x0) > Math.abs(d) + 4) { sh = null; return; }
        if (d > 6 && sh.scrollTop <= 0) { drag = true; sh.style.transition = 'none'; sh.style.animation = 'none'; }
        else { if (d < -6 || sh.scrollTop > 0) sh = null; return; }
      }
      e.preventDefault();
      v = (y - lastY) / Math.max(1, now - lastT); lastY = y; lastT = now;
      dy = Math.max(0, d);
      sh.style.transform = 'translate3d(0,' + dy + 'px,0)';
      bg.style.backgroundColor = 'rgba(7,29,54,' + (0.45 * Math.max(0, 1 - dy / Math.max(240, sh.offsetHeight))).toFixed(3) + ')';
    }, { passive: false });
    function end() {
      if (!sh) return;
      var s = sh, b = bg; sh = null;
      if (!drag) return;
      drag = false;
      if (dy > Math.min(140, s.offsetHeight * 0.3) || v > 0.6) {
        s.style.transition = 'transform .22s cubic-bezier(.4,0,1,1)'; s.style.transform = 'translate3d(0,100%,0)';
        b.style.transition = 'background-color .22s'; b.style.backgroundColor = 'rgba(7,29,54,0)';
        setTimeout(function () { if (b.parentNode) b.remove(); }, 230);
      } else {
        s.style.transition = 'transform .26s cubic-bezier(.2,.9,.25,1)'; s.style.transform = '';
        b.style.transition = 'background-color .26s'; b.style.backgroundColor = '';
        setTimeout(function () { s.style.transition = ''; b.style.transition = ''; }, 270);
      }
    }
    document.addEventListener('touchend', end, { passive: true });
    document.addEventListener('touchcancel', end, { passive: true });
  })();
  /* εικόνες: εμφανίζονται απαλά όταν φορτώσουν (όσες έχουν ήδη φορτώσει, αμέσως) */
  (function () {
    if (!window.MutationObserver) return;
    var seen = Object.create(null), SEL = '.ph>img,.mem-ph img';
    function prep(img) {
      if (img.__fx) return; img.__fx = 1;
      var src = img.getAttribute('src') || '';
      if (!src || seen[src] || (img.complete && img.naturalWidth > 0)) { seen[src] = 1; return; }
      img.classList.add('ldg');
      var done = function () { img.classList.remove('ldg'); if (img.naturalWidth) seen[img.getAttribute('src') || ''] = 1; };
      img.addEventListener('load', done, { once: true });
      img.addEventListener('error', done, { once: true });
      setTimeout(done, 4000);
    }
    function scan(n) {
      if (n.nodeType !== 1) return;
      if (n.matches && n.matches(SEL)) prep(n);
      if (n.querySelectorAll) { var l = n.querySelectorAll(SEL); for (var i = 0; i < l.length; i++) prep(l[i]); }
    }
    new MutationObserver(function (ms) {
      for (var i = 0; i < ms.length; i++) for (var j = 0; j < ms[i].addedNodes.length; j++) scan(ms[i].addedNodes[j]);
    }).observe(document.body, { childList: true, subtree: true });
    scan(document.body);
  })();

  /* ================= start ================= */
  var fs = Number(load('syn_fs')); if (fs) document.documentElement.style.setProperty('--fs', fs + 'px');
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  var cachedCats = load('syn_cats'); if (cachedCats) setCats(cachedCats);
  var cached = load('syn_posts');
  if (cached && cached.length) { cacheRaw = cached; addPosts(cached); }
  render();
  badge();
  Promise.all([loadOverrides(), loadCats()]).then(function () { classifyAll(); if (S.posts.length) onData(true); });
  loadAllPosts();
  loadFeed();

  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); });
  }
  window.__syn = S; // για έλεγχο
})();
