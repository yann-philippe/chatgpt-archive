/* Capturer les photos et séparer les pictogrammes avant de nettoyer le DOM. */
(() => {
  const drawn = new WeakMap();
  const attribute = (el, key) => el.getAttribute(key) || '';
  const mediaHost = url => /(?:oaiusercontent\.com|oaistatic\.com\/.*(?:image|file)|blob\.core\.windows\.net|amazonaws\.com|chatgpt\.com\/(?:backend-api\/(?:files|estuary)|api\/library\/files))\b/i.test(url);

  function sourceOf(img) {
    return img.currentSrc || attribute(img, 'src') || attribute(img, 'data-src') || attribute(img, 'data-original') || '';
  }

  function attachmentName(img) {
    // Limiter la recherche à la carte proche pour ne pas prendre le nom d'un autre fichier.
    let node = img.parentElement;
    for (let depth = 0; node && depth < 4; depth++, node = node.parentElement) {
      const text = [attribute(node, 'aria-label'), attribute(node, 'title'), node.textContent || ''].join(' ').trim();
      if (text.length > 500) break;
      const match = text.match(/([^\n<>/\\]{1,120}\.(?:pdf|docx?|xlsx?|pptx?|txt|zip|rar|csv|mp4|mov|jpe?g|png|webp|gif))(?=\s|$)/i);
      if (match) return match[1].trim();
    }
    return '';
  }

  function classify(img) {
    const source = sourceOf(img), alt = attribute(img, 'alt');
    const rect = img.getBoundingClientRect();
    const width = Math.round(rect.width || Number(attribute(img, 'width')) || 0);
    const height = Math.round(rect.height || Number(attribute(img, 'height')) || 0);
    const name = attachmentName(img);
    const isMedia = mediaHost(source) || /^(?:blob:|data:image\/(?:png|jpe?g|webp|gif|avif))/i.test(source);
    const isAsset = /\/(?:assets|static|icons|file-types|file_types|mimetypes)\//i.test(source);
    const fileWord = /(?:adobe[-_ ]?(?:reader|acrobat|pdf)|acrobat[-_ ]?(?:icon|logo)|(?:icon|logo)[-_ ]?acrobat|pdf[-_ ]?(?:icon|logo)|(?:icon|logo)[-_ ]?pdf|file[-_ ]?(?:type|icon)|mimetype)/i;
    const iconDescription = /(?:icon|logo|ic[oô]ne|pictogramme).*(?:pdf|acrobat|document|fichier)|(?:pdf|acrobat|document|fichier).*(?:icon|logo|ic[oô]ne)/i.test(alt);
    const small = width > 0 && height > 0 && width <= 96 && height <= 96;
    // Une photographie de logo hébergée comme contenu reste une photographie.
    const iconContainer = !!img.closest('[class*="acrobat"], [id*="acrobat"], [data-testid*="file-icon"], [data-testid*="attachment-icon"]');
    const staticFileIcon = isAsset && /(?:acrobat|adobe|pdf|word|excel|powerpoint|docx|pptx|xlsx)/i.test(source);
    const semanticFileIcon = small && /^(?:acrobat|pdf|adobe acrobat|document|fichier)$/i.test(alt.trim()) && !mediaHost(source);
    const explicitFileIcon = iconContainer || staticFileIcon || semanticFileIcon || (fileWord.test(source) && !mediaHost(source)) || (iconDescription && (isAsset || (small && !mediaHost(source) && !source.startsWith('blob:')))) || (/\.svg(?:[?#]|$)/i.test(source) && /(?:pdf|docx?|xlsx?|pptx?)[-_./]/i.test(source) && !mediaHost(source));
    const nonImageFile = /\.(?:pdf|docx?|xlsx?|pptx?|txt|zip|rar|csv|mp4|mov)$/i.test(name);
    const attachmentIcon = !!name && small && (isAsset || !isMedia || /^data:image\/svg/i.test(source) || (nonImageFile && !mediaHost(source) && !source.startsWith('blob:')));
    const avatar = !!img.closest('[data-testid*="avatar"], [class*="avatar"], [data-testid*="favicon"]');
    const tinyUi = width > 0 && height > 0 && width <= 40 && height <= 40 && !isMedia;
    const uiAsset = isAsset && /(?:avatar|favicon|spinner|loading|chevron|brand|openai[-_]logo|chatgpt[-_]logo|logo[-_]openai)/i.test(source);
    return {source, width, height, name, kind: explicitFileIcon || attachmentIcon ? 'file-icon' : avatar || tinyUi || uiAsset ? 'ui-icon' : 'content'};
  }

  function loadedData(img, source) {
    if (source.startsWith('data:image/')) return source;
    if (!img.complete || !img.naturalWidth || !img.naturalHeight) return '';
    const previous = drawn.get(img);
    const key = source + ':' + img.naturalWidth + ':' + img.naturalHeight;
    if (previous?.key === key) return previous.data;
    let data = '';
    if (img.naturalWidth * img.naturalHeight <= 32 * 1024 * 1024) {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth; canvas.height = img.naturalHeight;
        canvas.getContext('2d').drawImage(img, 0, 0);
        const value = canvas.toDataURL('image/png');
        if (value.length <= 12 * 1024 * 1024) data = value;
      } catch { /* Une image CORS sera essayée via son URL plus tard. */ }
    }
    drawn.set(img, {key, data});
    return data;
  }

  function snapshot(sourceRoot, clone) {
    const originals = [...(sourceRoot.tagName==='IMG'?[sourceRoot]:[]),...sourceRoot.querySelectorAll('img')];
    const copies = [...clone.querySelectorAll('img')];
    originals.forEach((img, index) => {
      const copy = copies[index]; if (!copy) return;
      const meta = classify(img);
      copy.setAttribute('data-archive-kind', meta.kind);
      copy.setAttribute('data-archive-source', meta.source);
      if (meta.name) copy.setAttribute('data-archive-file-name', meta.name);
      // Ne jamais laisser une petite icône retrouver sa grande taille intrinsèque.
      const width = meta.width || img.naturalWidth;
      if (width > 0) copy.setAttribute('width', String(Math.min(900, Math.max(1, Math.round(width)))));
      if (meta.kind === 'content') {
        const data = loadedData(img, meta.source);
        if (data) copy.setAttribute('data-archive-loaded', data);
      }
    });
    const selector = '[style*="background"], [role="img"], [data-testid*="thumbnail"]';
    const originalsWithBackground = [...(sourceRoot.matches?.(selector)?[sourceRoot]:[]),...sourceRoot.querySelectorAll(selector)];
    const copiesWithBackground = [...(clone.matches?.(selector)?[clone]:[]),...clone.querySelectorAll(selector)];
    originalsWithBackground.forEach((el, index) => {
      const copy = copiesWithBackground[index]; if (!copy || el.querySelector('img')) return;
      const background = getComputedStyle(el).backgroundImage;
      const match = background.match(/^url\(["']?(.*?)["']?\)$/);
      if (!match || !(mediaHost(match[1]) || /^(?:blob:|data:image\/)/i.test(match[1]))) return;
      const img = document.createElement('img');
      img.setAttribute('src', match[1]); img.setAttribute('alt', attribute(el, 'aria-label'));
      img.setAttribute('data-archive-source', match[1]); img.setAttribute('data-archive-kind', 'content');
      const rect = el.getBoundingClientRect(); if (rect.width > 0) img.setAttribute('width', String(Math.min(900, Math.round(rect.width))));
      copy.prepend(img);
    });
  }

  function removeIcons(root) {
    let files = 0, ui = 0;
    for (const img of root.querySelectorAll('img[data-archive-kind="file-icon"], img[data-archive-kind="ui-icon"]')) {
      if (attribute(img, 'data-archive-kind') === 'file-icon') {
        const name = attribute(img, 'data-archive-file-name');
        const label = document.createElement('span');
        label.setAttribute('data-archive-attachment', 'true');
        label.textContent = name ? '[Pièce jointe : ' + name + ']' : '[Pièce jointe]';
        img.replaceWith(label); files++;
      } else { img.remove(); ui++; }
    }
    return {files, ui};
  }

  globalThis.ChatArchiveMedia = {sourceOf, classify, snapshot, removeIcons};
})();
