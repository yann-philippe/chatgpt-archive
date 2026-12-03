/* Lecture de la branche courante. Les points d'accès du site sont un recours privé,
   non une API publique garantie. Aucun token ne quitte l'origine ChatGPT. */
(() => {
  const escape = text => String(text).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const safeUrl = value => {
    try { const u = new URL(value, location.href); return ['https:', 'http:', 'blob:'].includes(u.protocol) || (u.protocol === 'data:' && /^data:image\//.test(value)) ? u.href : ''; } catch { return ''; }
  };
  const conversationId = url => {
    const match = new URL(url).pathname.match(/\/(?:c|conversation)\/([a-zA-Z0-9_-]+)/);
    return match?.[1] || '';
  };
  const HIDDEN_TYPES = ['user_editable_context', 'model_editable_context', 'thoughts', 'reasoning_recap', 'system_error'];

  // Citations web : marqueurs internes remplacés par leur lien lisible, résidus supprimés.
  function cleanCitations(text, references = [], slots = {n: 0}) {
    let out = text;
    for (const ref of references) {
      const matched = ref?.matched_text;
      if (typeof matched !== 'string' || !matched.trim()) continue;
      const alt = typeof ref.alt === 'string' ? ref.alt : '';
      out = out.split(matched).join(alt);
    }
    return cleanWidgets(slots, out
      .replace(/[^]*/g, '')
      .replace(/[-]/g, '')
      .replace(/【[^】]{0,80}†[^】]{0,200}】/g, ''));
  }

  // Composants d'affichage ChatGPT (<Entity/>, <grid>, <box>, <AsyncImage/>…) : convertis en texte lisible.
  // Attributs : chaînes entre guillemets ou accolades (peuvent contenir « > », ex. onClick={()=>…}).
  const ATTRS = '(?:[^>"{]|"[^"]*"|\\{(?:[^{}]|\\{(?:[^{}]|\\{[^{}]*\\})*\\})*\\})*';
  const WIDGET_TAGS = 'Entity|Cite|AsyncImageGroup|AsyncImage|badge|box|button|caption|divider|grid-item|grid|icon|list-item|list|radio-group|radio|row|text|title';
  const widgetTag = () => new RegExp('<(/?)(' + WIDGET_TAGS + ')\\b(' + ATTRS + ')>', 'g');
  // Les vignettes <AsyncImage> ne sont pas dans l'historique : un emplacement numéroté est réservé,
  // rempli ensuite depuis la page affichée (même ordre que dans le message).
  function cleanWidgets(slots, text) {
    if (!widgetTag().test(text)) return text;
    return text.split(/(```[\s\S]*?```)/g).map((chunk, i) => {
      if (i % 2 || !widgetTag().test(chunk)) return chunk;
      return chunk.replace(widgetTag(), (all, close, name, attrs) => {
        if (name === 'Entity') return close ? '' : (attrs.match(/value="([^"]*)"/)?.[1] || '');
        if (name === 'AsyncImage' || name === 'AsyncImageGroup') {
          if (close) return '';
          const count = name === 'AsyncImage' ? 1 : (attrs.match(/query=\{\[([\s\S]*?)\]\}/)?.[1].match(/"(?:[^"\\]|\\.)*"/g) || []).length;
          let out = '\n\n';
          for (let i = 0; i < count; i++) out += '![](archive-slot://' + (slots.n++) + ')\n\n';
          return out;
        }
        if (name === 'Cite' || name === 'icon') return '';
        if (name === 'divider') return '\n\n---\n\n';
        if (name === 'list-item') return close ? '\n' : '\n- ';
        if (name === 'title') return close ? '**\n\n' : '\n\n**';
        if (name === 'badge') return close ? ']' : '[';
        return '\n\n';
      }).replace(/^[ \t]+/gm, '').replace(/\n{3,}/g, '\n\n').replace(/\*\*\s*\*\*/g, '');
    }).join('');
  }

  function partsOf(message) {
    const parts = [], raw = message.content;
    const refs = message.metadata?.content_references || [];
    const slots = {n: 0};
    const add = part => {
      if (typeof part === 'string') { const text = cleanCitations(part, refs, slots); if (text.trim()) parts.push({type:'text', text}); return; }
      if (!part || typeof part !== 'object') return;
      const pointer = part.asset_pointer || part.image_url?.url || (typeof part.image_url === 'string' ? part.image_url : '') || (part.type === 'image' ? part.url : '');
      if (pointer) { parts.push({type:'image', pointer, alt:'Image de la conversation'}); return; }
      if (typeof part.text === 'string') add(part.text);
      if (Array.isArray(part.parts)) part.parts.forEach(add);
    };
    if (typeof raw === 'string') add(raw);
    else if (Array.isArray(raw?.parts)) raw.parts.forEach(add);
    else if (typeof raw?.text === 'string') add(raw.text);
    else if (raw?.asset_pointer || raw?.image_url) add(raw);
    for (const file of message.metadata?.attachments || []) {
      const mime = file.mime_type || file.mimeType || '';
      const name = file.name || file.filename || 'Pièce jointe';
      const pointer = file.asset_pointer || file.id || file.file_id || '';
      if (mime.startsWith('image/') && pointer && !parts.some(p => p.pointer?.includes(pointer))) parts.push({type:'image', pointer, alt:name});
      else if (!mime.startsWith('image/')) parts.push({type:'attachment', text:name});
    }
    if (slots.n) parts.slots = slots.n;
    return parts;
  }

  function parseConversation(data, expectedId = '') {
    if (!data || !data.mapping || typeof data.mapping !== 'object' || !data.current_node) throw Error('Format d’historique non reconnu');
    const returnedId = data.conversation_id || data.id;
    if (returnedId && expectedId && returnedId !== expectedId) throw Error('La conversation reçue ne correspond pas à l’onglet');
    const seen = new Set(), chain = []; let id = data.current_node, complete = false;
    while (id !== null && id !== undefined) {
      if (seen.has(id)) throw Error('Cycle dans l’historique');
      if (seen.size >= 50000) throw Error('Historique trop volumineux');
      seen.add(id); const node = data.mapping[id];
      if (!node) break;
      chain.push(node);
      if (Object.prototype.hasOwnProperty.call(node, 'parent') && node.parent === null) { complete = true; break; }
      id = node.parent;
    }
    const records = [];
    for (const node of chain.reverse()) {
      const m = node.message;
      if (!m || HIDDEN_TYPES.includes(m.content?.content_type)) continue;
      if (m.metadata?.is_visually_hidden_from_conversation || m.channel === 'analysis') continue;
      const role = m.author?.role;
      if (!['user', 'assistant', 'tool'].includes(role)) continue;
      let parts = partsOf(m);
      const slots = parts.slots || 0;
      if (role === 'tool' || (role === 'assistant' && m.recipient && m.recipient !== 'all')) parts = parts.filter(p => p.type === 'image');
      if (!parts.length) continue;
      records.push({key:'api:' + (m.id || node.id), role:role === 'tool' ? 'assistant' : role, parts, time:m.create_time || null, messageId:m.id || node.id, slots:parts.some(p => p.type === 'text') ? slots : 0});
    }
    if (!records.length) throw Error('Historique vide');
    return {title:data.title || '', records, complete, nodeCount:chain.length};
  }

  const cookie = name => {
    try { return (globalThis.document?.cookie || '').split('; ').find(c => c.startsWith(name + '='))?.slice(name.length + 1) || ''; } catch { return ''; }
  };

  async function load(url, {fetcher = fetch, signal, onError = () => {}} = {}) {
    const id = conversationId(url); if (!id) { onError('URL sans identifiant de conversation'); return null; }
    let token = '';
    // En-têtes attendus par le site : espace de travail (Team/Edu/Enterprise) et appareil.
    const account = decodeURIComponent(cookie('_account')), device = decodeURIComponent(cookie('oai-did'));
    const request = async path => {
      const headers = {};
      if (token) headers.Authorization = 'Bearer ' + token;
      if (account && account !== 'personal') headers['ChatGPT-Account-Id'] = account;
      if (device) headers['OAI-Device-Id'] = device;
      const timeout = AbortSignal.timeout(30000);
      const r = await fetcher(new URL(path, url).href, {credentials:'include', headers, signal:signal ? AbortSignal.any([signal, timeout]) : timeout});
      if (!r.ok) throw Error('HTTP ' + r.status);
      return r.json();
    };
    try {
      try { const session = await request('/api/auth/session'); token = session.accessToken || session.access_token || ''; } catch { /* La session par cookie peut suffire. */ }
      const data = await request('/backend-api/conversation/' + encodeURIComponent(id));
      const result = parseConversation(data, id);
      if (!result.complete) throw Error('début de l’historique absent de la réponse');
      const imageUrls = new Map();
      const resolveImage = async pointer => {
        if (/^(?:https?:|blob:|data:image\/)/i.test(pointer)) return safeUrl(pointer);
        // « file-service://file-XXX » : ignorer le schéma, sinon « file-service » serait pris pour l'identifiant.
        const fileId = String(pointer).replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').match(/^file[-_][a-zA-Z0-9_-]+/)?.[0];
        if (!fileId) return '';
        if (!imageUrls.has(fileId)) imageUrls.set(fileId, (async () => {
          for (const path of ['/backend-api/files/' + encodeURIComponent(fileId) + '/download', '/backend-api/files/download/' + encodeURIComponent(fileId) + '?conversation_id=' + encodeURIComponent(id) + '&inline=true']) {
            try { const value = await request(path); const candidate = value.download_url || value.url; if (candidate) return safeUrl(candidate); } catch { /* Essayer la forme suivante. */ }
          }
          return '';
        })());
        return imageUrls.get(fileId);
      };
      return {...result, resolveImage, dispose:() => { token = ''; imageUrls.clear(); }};
    } catch (e) { token = ''; onError(e?.name === 'AbortError' || e?.name === 'TimeoutError' ? 'délai dépassé ou annulé' : e?.message || String(e)); return null; }
  }

  // Texte utilisateur : affiché tel quel, comme dans ChatGPT (pas d'interprétation Markdown).
  function plainText(text) {
    return text.split(/\n{2,}/).map(block => '<p>' + escape(block).replace(/\n/g, '<br>') + '</p>').join('\n');
  }

  function renderRecord(record) {
    const renderer = new marked.Renderer();
    renderer.html = token => escape(token.text);
    renderer.image = token => {
      const slot = String(token.href).match(/^archive-slot:\/\/(\d+)$/);
      if (slot) return '<img data-archive-slot="' + slot[1] + '" data-archive-kind="content" alt="Image" width="220">';
      const url = safeUrl(token.href); return url ? '<img data-archive-source="' + escape(url) + '" data-archive-kind="content" alt="' + escape(token.text || 'Image') + '" width="720">' : escape(token.text || 'Image');
    };
    renderer.link = function(token) {
      const text = this.parser.parseInline(token.tokens), url = safeUrl(token.href);
      return url ? '<a href="' + escape(url) + '">' + text + '</a>' : text;
    };
    return record.parts.map(part => {
      if (part.type === 'text') return record.role === 'user' ? plainText(part.text) : marked.parse(part.text, {gfm:true, breaks:false, renderer});
      if (part.type === 'image') return '<img data-archive-asset="' + escape(part.pointer) + '" data-archive-kind="content" alt="' + escape(part.alt || 'Image') + '" width="720">';
      return '<p>[Pièce jointe : ' + escape(part.text) + ']</p>';
    }).join('\n');
  }
  globalThis.ChatArchiveHistory = {conversationId, partsOf, parseConversation, cleanCitations, load, renderRecord};
})();
