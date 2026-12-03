void (async () => {
  if (window.__chatArchiveRunning) return;
  window.__chatArchiveRunning = true;

  const panel = document.createElement('div');
  panel.setAttribute('data-chat-archive-ui', 'true');
  panel.style.cssText = 'position:fixed;right:20px;bottom:20px;z-index:2147483647;background:#152b2b;color:white;padding:18px;border-radius:12px;font:14px system-ui;max-width:400px;box-shadow:0 4px 24px #0005';
  const label = document.createElement('div'), stop = document.createElement('button');
  stop.textContent = 'Annuler';
  stop.style.cssText = 'margin-top:12px;padding:6px 12px';
  panel.append(label, stop);
  document.body.append(panel);

  let cancelled = false;
  const aborter = new AbortController();
  stop.onclick = () => { cancelled = true; aborter.abort(); };
  const update = s => label.textContent = s;
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const check = () => { if (cancelled) throw Error('Export annulé'); };
  const escape = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  const warnings = [], cache = new Map(), timeline = new ChatArchiveCollector.Timeline();
  let scroll, original, observer, history, collectionNote = '', pageMode = false, historyError = '';

  const roots = () => { const result = [document]; for (let i = 0; i < result.length; i++) for (const e of result[i].querySelectorAll('*')) if (e.shadowRoot) result.push(e.shadowRoot); return result; };
  const select = selector => roots().flatMap(root => [...root.querySelectorAll(selector)]);
  const eligible = el => !el.closest('[data-chat-archive-ui],nav,aside,form,[contenteditable="true"]') && (el.textContent.trim() || el.querySelector('img'));
  const outermost = found => found.filter(el => !found.some(parent => parent !== el && parent.contains(el)));

  const turns = () => {
    for (const selector of ['[data-testid^="conversation-turn-"]', 'article[data-turn]', '[data-message-author-role]', '[data-message-id]', '[data-testid="user-message"], [data-testid="assistant-message"]', '[data-testid="conversation-turn"]', '[role="log"] > *']) {
      const found = select(selector).filter(eligible);
      if (found.length) { pageMode = false; return outermost(found); }
    }
    const candidates = select('main, [role="main"], #thread, [data-testid="conversation"], [role="log"]');
    const container = candidates.find(el => el.textContent.trim().length > 30);
    if (!container) return [];
    pageMode = true;
    // Découper en blocs conservables même si le site recycle la page entière.
    const blockSelector = 'p,h1,h2,h3,h4,h5,h6,pre,table,ul,ol,blockquote,figure,img,.whitespace-pre-wrap,div[dir="auto"]';
    const blocks = [...container.querySelectorAll(blockSelector)].filter(eligible);
    for (const div of container.querySelectorAll('div')) {
      if (!eligible(div) || div.querySelector(blockSelector) || [...div.children].some(child => child.tagName === 'DIV' && child.textContent.trim())) continue;
      if (div.textContent.trim()) blocks.push(div);
    }
    const result = outermost([...new Set(blocks)]).sort((a, b) => a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1);
    return result.length ? result : [container];
  };

  const fingerprint = text => { let a = 2166136261, b = 5381; for (let i = 0; i < text.length; i++) { a = Math.imul(a ^ text.charCodeAt(i), 16777619); b = Math.imul(b, 33) ^ text.charCodeAt(i); } return (a >>> 0) + ':' + (b >>> 0) + ':' + text.length; };

  // Cache par élément : un message inchangé n'est ni recloné ni réanalysé à chaque mutation.
  const recordCache = new WeakMap();
  function capture(direction = 'down') {
    const records = [];
    for (const el of turns()) {
      const roleEl = el.matches('[data-message-author-role]') ? el : el.querySelector('[data-message-author-role]');
      const messageId = roleEl?.getAttribute('data-message-id') || el.getAttribute('data-message-id');
      const normalized = el.textContent.replace(/\s+/g, ' ').trim();
      const imgs = el.tagName === 'IMG' ? [el] : [...el.querySelectorAll('img')];
      const imageState = imgs.map(img => ChatArchiveMedia.sourceOf(img) + (img.complete && img.naturalWidth ? '+' : '-')).join('|');
      const signature = (messageId || '') + '#' + (el.getAttribute('data-testid') || '') + '#' + fingerprint(normalized + '|' + imageState);
      const cached = recordCache.get(el);
      if (cached && cached.signature === signature) { records.push(cached.record); continue; }

      const role = roleEl?.getAttribute('data-message-author-role') || el.getAttribute('data-turn') || (el.getAttribute('data-testid') === 'user-message' ? 'user' : el.getAttribute('data-testid') === 'assistant-message' ? 'assistant' : 'conversation');
      const content = document.createElement('div');
      content.append(el.cloneNode(true));
      ChatArchiveMedia.snapshot(el, content);
      const rawNumber = (el.getAttribute('data-testid') || '').match(/^conversation-turn-(\d+)$/)?.[1];
      const number = rawNumber === undefined ? null : Number(rawNumber);
      const sources = [...content.querySelectorAll('img[data-archive-kind="content"]')].map(img => img.getAttribute('data-archive-source')).join('|');
      const key = messageId ? 'message:' + messageId : number !== null ? 'turn:' + number : role + ':' + fingerprint(normalized + '|' + sources);
      const record = {key, role, content, number};
      recordCache.set(el, {signature, record});
      records.push(record);
    }
    timeline.add(records, direction);
    return records.map(r => r.key).join('|');
  }

  const snippet = record => (record?.content.textContent || 'Image ou pièce jointe').replace(/\s+/g, ' ').trim().slice(0, 160);
  const visibleImages = select('img').map(img => ({source:ChatArchiveMedia.sourceOf(img)}));
  let removedFileIcons = 0, removedUiIcons = 0;

  function clean(root) {
    for (const button of root.querySelectorAll('button')) if (button.querySelector('img[data-archive-kind="content"], img[data-archive-kind="file-icon"]')) button.replaceWith(...button.childNodes);
    const removed = ChatArchiveMedia.removeIcons(root);
    removedFileIcons += removed.files; removedUiIcons += removed.ui;
    root.querySelectorAll('script,style,iframe,object,embed,form,input,textarea,button,video,audio,source,[data-testid*="copy"],.sr-only,nav').forEach(e => e.remove());
    root.querySelectorAll('[aria-hidden="true"]').forEach(e => { if (!e.querySelector('img[data-archive-kind="content"], [data-archive-attachment]')) e.remove(); });
    const keep = ['href','src','alt','title','colspan','rowspan','width','height','data-archive-source','data-archive-asset','data-archive-loaded','data-archive-kind','data-archive-attachment'];
    for (const e of [root, ...root.querySelectorAll('*')]) {
      for (const a of [...e.attributes]) if (!keep.includes(a.name)) e.removeAttribute(a.name);
      if (e.tagName === 'A') {
        const href = e.getAttribute('href'); if (!href) continue;
        try { const u = new URL(href, location.href); if (!['http:','https:','mailto:'].includes(u.protocol)) e.removeAttribute('href'); else e.setAttribute('href', u.href); } catch { e.removeAttribute('href'); }
      }
    }
    root.querySelectorAll('svg').forEach(e => e.remove());
    for (const inner of root.querySelectorAll('article')) { const div = document.createElement('div'); div.append(...inner.childNodes); inner.replaceWith(div); }
  }

  const blobToData = blob => new Promise((resolve, reject) => { const f = new FileReader(); f.onload = () => resolve(f.result); f.onerror = reject; f.readAsDataURL(blob); });
  async function fetchImage(url, credentials) {
    const r = await fetch(url, {credentials, signal:AbortSignal.any([aborter.signal, AbortSignal.timeout(25000)])});
    if (!r.ok) throw Error('HTTP ' + r.status);
    const blob = await r.blob();
    if (!blob.type.startsWith('image/')) throw Error('Non image');
    if (blob.size > 40 * 1024 * 1024) throw Error('Image trop volumineuse');
    return blobToData(blob);
  }
  async function imageData(url) {
    if (cache.has(url)) return cache.get(url);
    const task = (async () => {
      if (url.startsWith('data:image/')) return url;
      let sameOrigin = false; try { sameOrigin = new URL(url, location.href).origin === location.origin; } catch { return null; }
      // URL signée d'un hébergeur : sans cookie d'abord (compatible CORS « * »), puis avec, puis via l'extension.
      for (const credentials of sameOrigin ? ['include'] : ['omit', 'include']) {
        try { return await fetchImage(url, credentials); } catch { if (cancelled) return null; }
      }
      if (!url.startsWith('https:')) return null;
      try { const reply = await chrome.runtime.sendMessage({type:'archive-image', url}); return reply?.data || null; } catch { return null; }
    })();
    cache.set(url, task);
    return task;
  }

  // Parcourt la page de haut en bas et relève, par message, les images affichées par ChatGPT.
  async function harvestSlotImages(records, out) {
    const wanted = new Set(records.map(r => r.messageId));
    // Identifiant du message : attributs actuels du site, avec repli sur l'ancien data-message-id.
    const ID_SELECTOR = '[data-chatgpt-selection-message-id],[data-dil-source-message-id],[data-message-id]';
    const idOf = img => { const holder = img.closest(ID_SELECTOR); return holder && (holder.getAttribute('data-chatgpt-selection-message-id') || holder.getAttribute('data-dil-source-message-id') || holder.getAttribute('data-message-id')); };
    const harvest = () => {
      const groups = new Map();
      for (const img of select('img')) {
        const id = idOf(img);
        if (!id || !wanted.has(id) || ChatArchiveMedia.classify(img).kind !== 'content') continue;
        if (!groups.has(id)) groups.set(id, []);
        groups.get(id).push({src:ChatArchiveMedia.sourceOf(img), alt:img.alt, widget:!!img.closest('[data-d-component="image"]')});
      }
      for (const [id, all] of groups) {
        const widgets = all.filter(x => x.widget), list = widgets.length ? widgets : all;
        const previous = out.get(id);
        if (!previous || list.filter(x => x.src).length > previous.filter(x => x.src).length) out.set(id, list);
      }
    };
    const first = select('[data-message-author-role]')[0] || select(ID_SELECTOR)[0] || select('main')[0];
    const container = first && ChatArchiveCollector.findScroller(first, {all:select('main * , [role="main"] *')});
    if (!container) return;
    const start = container.scrollTop;
    const expected = new Map(records.map(r => [r.messageId, r.slots]));
    const complete = () => [...expected].every(([id, n]) => (out.get(id) || []).filter(x => x.src).length >= n);
    const progress = () => update('Récupération des vignettes depuis la page : ' + [...expected].filter(([id, n]) => (out.get(id) || []).filter(x => x.src).length >= n).length + ' / ' + expected.size + ' messages');
    try {
      // Remonter jusqu'à ce que la hauteur se stabilise (le site charge les anciens messages au fil de la remontée).
      let lastHeight = -1, stable = 0;
      for (let i = 0; i < 40 && stable < 3; i++) {
        container.scrollTop = 0; await wait(700); check(); harvest(); progress();
        stable = container.scrollTop <= 2 && container.scrollHeight === lastHeight ? stable + 1 : 0;
        lastHeight = container.scrollHeight;
      }
      // Redescendre jusqu'au bas, en s'arrêtant dès que toutes les vignettes sont trouvées.
      let atBottom = 0;
      for (let step = 0; step < 1500 && atBottom < 3 && !complete(); step++) {
        container.scrollTop += Math.max(80, container.clientHeight * .6);
        await wait(450); check(); harvest(); progress();
        atBottom = container.scrollTop + container.clientHeight >= container.scrollHeight - 4 ? atBottom + 1 : 0;
      }
    } finally { container.scrollTop = start; }
  }

  try {
    update('Lecture de l’historique complet…');
    history = await ChatArchiveHistory.load(location.href, {signal:aborter.signal, onError:message => historyError = message});
    check();
    let ordered = [];
    if (history) {
      pageMode = false;
      ordered = history.records.map(record => { const content = document.createElement('div'); content.innerHTML = ChatArchiveHistory.renderRecord(record); return {...record, content}; });
      collectionNote = 'Historique de la branche courante lu : ' + ordered.length + ' messages, du premier au dernier.';
      update(collectionNote);
      // Vignettes de recherche (<AsyncImage>) : absentes de l'historique, présentes dans la page affichée.
      const slotRecords = ordered.filter(r => r.slots);
      if (slotRecords.length) {
        const found = new Map();
        try { await harvestSlotImages(slotRecords, found); } catch (e) { if (cancelled) throw e; }
        let missing = 0, placed = 0;
        for (const r of slotRecords) for (const img of r.content.querySelectorAll('img[data-archive-slot]')) {
          const hit = found.get(r.messageId)?.[Number(img.getAttribute('data-archive-slot'))];
          if (hit?.src) { img.setAttribute('data-archive-source', hit.src); if (hit.alt) img.setAttribute('alt', hit.alt); img.removeAttribute('data-archive-slot'); placed++; }
          else { img.remove(); missing++; }
        }
        if (missing) warnings.push(missing + ' vignettes illustrant des réponses n’ont pas été retrouvées dans la page (' + placed + ' reprises).');
      }
    } else {
      update('Historique indisponible (' + (historyError || 'raison inconnue') + '). Chargement par défilement…');
      let first;
      for (let attempt = 0; attempt < 10 && !first; attempt++) { check(); first = turns()[0]; if (!first) await wait(500); }
      if (!first) throw Error('Zone de conversation introuvable. Diagnostic : ' + select('main').length + ' main, ' + select('article').length + ' articles, ' + select('[data-message-author-role]').length + ' rôles, ' + roots().length + ' documents.');
      scroll = ChatArchiveCollector.findScroller(first, {all:select('main * , [role="main"] *')});
      if (!scroll) throw Error('Zone de défilement introuvable');
      original = scroll.scrollTop;
      let direction = 'up';
      capture(direction);
      // Conserver les messages avant que le site ne les retire du DOM.
      let queued = false;
      observer = new MutationObserver(() => {
        if (queued || cancelled) return;
        queued = true;
        setTimeout(() => { queued = false; if (!cancelled && window.__chatArchiveRunning) capture(direction); }, 60);
      });
      observer.observe(scroll, {childList:true, subtree:true});
      const edges = await ChatArchiveCollector.walk(scroll, {
        capture:d => { direction = d; return capture(d); }, check,
        onProgress:d => update((d === 'up' ? 'Chargement des anciens messages' : 'Lecture jusqu’à la fin') + ' : ' + timeline.items.length + (pageMode ? ' blocs conservés' : ' messages conservés'))
      });
      observer.disconnect(); observer = undefined;
      capture('down');
      ordered = timeline.ordered();
      if (!ordered.length) throw Error('Aucun contenu conservé');
      const numeric = ordered.every(r => Number.isInteger(r.number));
      const gaps = numeric ? ordered.slice(1).filter((r, i) => r.number !== ordered[i].number + 1).length : 0;
      if (historyError) warnings.push('Lecture de l’historique impossible (' + historyError + ') : collecte par défilement de la page.');
      if (!edges.top || !edges.bottom) warnings.push('Le parcours n’a pas atteint ses deux extrémités : cet export est partiel.');
      if (numeric && ordered[0].number > 0) warnings.push('Le premier numéro de tour est ' + ordered[0].number + ' : le début de la conversation peut manquer.');
      if (gaps) warnings.push(gaps + ' discontinuités entre numéros de messages : cet export est potentiellement partiel.');
      if (timeline.joinsWithoutOverlap && !numeric) warnings.push('Certaines zones ne se recouvrent pas ; des messages peuvent manquer.');
      if (pageMode) warnings.push('Les messages sont conservés sous forme de blocs. Les limites entre messages ne sont pas reconnues.');
      collectionNote = (!edges.top || !edges.bottom || gaps || (numeric && ordered[0].number > 0) ? 'Attention : export potentiellement partiel. ' : '') + 'Collecte par défilement : ' + ordered.length + (pageMode ? ' blocs' : ' messages') + ' ; début ' + (edges.top ? 'atteint' : 'non atteint') + ', fin ' + (edges.bottom ? 'atteinte' : 'non atteinte') + '. Vérifier les extrémités ci-dessous.';
    }

    let total = 0, ok = 0, failed = 0;
    for (const m of ordered) { clean(m.content); total += m.content.querySelectorAll('img').length; }
    const sections = [];
    for (const m of ordered) {
      check();
      for (const img of m.content.querySelectorAll('img')) {
        check();
        update('Intégration des images : ' + (ok + failed + 1) + ' / ' + total);
        let url = img.getAttribute('data-archive-source') || img.getAttribute('src');
        const asset = img.getAttribute('data-archive-asset');
        if (!url && asset && history) url = await history.resolveImage(asset);
        if (!url && asset) { const match = visibleImages.find(v => v.source.includes(asset.replace(/^(?:file-service|sediment):\/\//, ''))); if (match) url = match.source; }
        const data = img.getAttribute('data-archive-loaded') || (url ? await imageData(url) : null);
        check();
        for (const a of [...img.attributes]) if (a.name.startsWith('data-archive-')) img.removeAttribute(a.name);
        if (data) { img.src = data; ok++; }
        else { failed++; const p = document.createElement('p'); p.textContent = '[Image non récupérée : ' + (img.alt || 'image') + ']'; img.replaceWith(p); }
      }
      sections.push('<article class="' + (m.role === 'user' ? 'user' : 'assistant') + '"><header>' + escape(m.role === 'user' ? 'Vous' : m.role === 'assistant' ? 'ChatGPT' : m.role === 'conversation' ? 'Conversation' : m.role) + '</header>' + m.content.innerHTML + '</article>');
    }

    const title = history?.title || document.title.replace(/\s*[-–|]\s*ChatGPT\s*$/i, '') || 'Conversation ChatGPT';
    warnings.push(removedFileIcons + ' icônes de fichier et ' + removedUiIcons + ' icônes d’interface retirées. Les fichiers PDF/Word restent des pièces jointes ; leur contenu n’est pas une image.');
    warnings.push('Export de la branche affichée. Les branches alternatives, pièces jointes non image et contenus de widgets ne sont pas archivés.');
    const firstText = snippet(ordered[0]), lastText = snippet(ordered[ordered.length - 1]);
    const verification = '<p class="bilan">' + escape(collectionNote) + '<br>Premier : ' + escape(firstText) + '<br>Dernier : ' + escape(lastText) + '</p>';
    const css = 'body{background:#f2f5f5;color:#172b2b;font:16px/1.65 system-ui;margin:0}main{max-width:950px;margin:auto;padding:32px 20px}h1{line-height:1.2}main>article{background:white;border:1px solid #dce4e4;border-radius:14px;padding:24px;margin:20px 0;overflow-wrap:anywhere}main>.user{background:#e6f3ef;margin-left:5%}main>article>header{font-size:13px;font-weight:700;color:#52736c;border-bottom:1px solid #dce4e4;padding-bottom:8px;margin-bottom:16px}img{display:block;max-width:100%;height:auto;border-radius:8px;margin:16px 0}pre{background:#162828;color:#eef7f4;padding:18px;border-radius:8px;overflow:auto;white-space:pre-wrap}code{font-family:monospace}table{border-collapse:collapse;width:100%}td,th{border:1px solid #ccd8d5;padding:8px;text-align:left}a{color:#067665}blockquote{border-left:3px solid #88b4a8;padding-left:16px}.bilan{font-size:13px;color:#526b65}@page{size:A4;margin:14mm}@media print{html,body{height:auto!important;overflow:visible!important}pre,table,main>article{overflow:visible!important}pre{break-inside:auto}details.bilan{display:block}body{background:white;font-size:11pt}main{padding:0}article{break-inside:auto}img{max-height:240mm;object-fit:contain;break-inside:avoid}h1,h2,h3,main>article>header{break-after:avoid}tr{break-inside:avoid}thead{display:table-header-group}.bilan{font-size:9pt}pre{color:black;background:#eee}}';
    const html = '<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; style-src \'unsafe-inline\'; font-src \'none\'"><title>' + escape(title) + '</title><style>' + css + '</style></head><body><main><h1>' + escape(title) + '</h1><p class="bilan">Export du ' + escape(new Date().toLocaleString('fr-FR')) + ' · ' + ordered.length + (pageMode ? ' sections de page · ' : ' messages · ') + ok + ' images intégrées · ' + failed + ' images manquantes<br>Source : ' + escape(location.href) + '</p>' + verification + '<details class="bilan"><summary>Limites et bilan</summary><ul>' + warnings.map(w => '<li>' + escape(w) + '</li>').join('') + '</ul></details>' + sections.join('\n') + '</main></body></html>';

    // Aperçu isolé et impression native : PDF avec texte sélectionnable.
    const modal = document.createElement('div');
    modal.setAttribute('data-chat-archive-ui', 'true');
    modal.style.cssText = 'position:fixed;inset:0;z-index:2147483646;background:#eef3f2;display:flex;flex-direction:column';
    const toolbar = document.createElement('div');
    toolbar.style.cssText = 'padding:14px 20px;background:#152b2b;color:white;font:14px system-ui;display:flex;gap:12px;align-items:center;flex-wrap:wrap';
    const summary = document.createElement('span');
    summary.textContent = ordered.length + (pageMode ? ' sections de page · ' : ' messages · ') + ok + ' images' + (failed ? ' · ' + failed + ' images manquantes' : '') + ' · ' + removedFileIcons + ' icônes de fichier retirées';
    const print = document.createElement('button'); print.textContent = 'Enregistrer le PDF'; print.disabled = true;
    const close = document.createElement('button'); close.textContent = 'Fermer';
    const review = document.createElement('div');
    review.style.cssText = 'padding:10px 20px;background:#fff8d9;color:#453c21;font:13px system-ui';
    const chars = ordered.reduce((n, m) => n + m.content.textContent.length, 0);
    review.textContent = collectionNote + ' - ' + chars + ' caractères - Premier : ' + firstText + ' - Dernier : ' + lastText;
    const hint = document.createElement('span');
    hint.textContent = 'Destination : Enregistrer au format PDF. Papier A4. Désactiver les en-têtes et pieds de page.';
    toolbar.append(summary, print, close, hint);
    const frame = document.createElement('iframe');
    frame.title = 'Aperçu de la conversation à exporter en PDF';
    frame.style.cssText = 'flex:1;width:100%;border:0;background:white';
    frame.addEventListener('load', async () => {
      await Promise.all([...frame.contentDocument.images].map(img => img.decode().catch(() => {})));
      print.disabled = false; print.focus();
    }, {once:true});
    frame.srcdoc = html;
    modal.append(toolbar, review, frame);
    document.body.append(modal);
    // Impression dans un onglet de premier niveau : l'impression d'un iframe peut tronquer les longs documents.
    const tab = document.createElement('button'); tab.textContent = 'PDF complet (nouvel onglet)';
    tab.title = 'Recommandé pour les longues conversations';
    toolbar.insertBefore(tab, close);
    tab.onclick = () => {
      const url = URL.createObjectURL(new Blob([html], {type:'text/html'}));
      const w = window.open(url, '_blank');
      if (!w) { summary.textContent = 'Fenêtre bloquée : autoriser les pop-ups pour chatgpt.com puis réessayer.'; return; }
      w.addEventListener('load', () => setTimeout(() => { try { w.focus(); w.print(); } catch {} }, 800));
      setTimeout(() => URL.revokeObjectURL(url), 600000);
    };
    print.onclick = () => { frame.contentWindow.focus(); frame.contentWindow.print(); };
    close.onclick = () => modal.remove();
    panel.remove();
  } catch (e) {
    update(e.message);
    stop.textContent = 'Fermer';
    stop.onclick = () => panel.remove();
  } finally {
    observer?.disconnect();
    history?.dispose();
    if (scroll && original !== undefined) scroll.scrollTop = original;
    window.__chatArchiveRunning = false;
  }
})();
