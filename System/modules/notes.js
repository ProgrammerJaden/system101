export function createNoteSanitizer(findNoteById) {
  function sanitizeNoteContent(value, attachments = []) {
    const allowedTags = new Set([
      'p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'mark', 'ul', 'ol', 'li',
      'h2', 'h3', 'blockquote', 'pre', 'code', 'table', 'thead', 'tbody', 'tr',
      'th', 'td', 'div', 'span', 'a', 'img', 'input'
    ]);
    const blockedTags = new Set(['script', 'style', 'iframe', 'object', 'embed', 'svg', 'math', 'form']);
    const noteAttachmentIds = new Set(attachments.map(attachment => attachment.id));
    const parsed = document.createElement('template');
    parsed.innerHTML = String(value || '');
    const output = document.createElement('div');
    const appendSafe = (source, target) => {
      [...source.childNodes].forEach(node => {
        if (node.nodeType === Node.TEXT_NODE) {
          target.appendChild(document.createTextNode(node.nodeValue || ''));
          return;
        }
        if (node.nodeType !== Node.ELEMENT_NODE) return;
        const tag = node.tagName.toLowerCase();
        if (blockedTags.has(tag)) return;
        if (!allowedTags.has(tag)) {
          appendSafe(node, target);
          return;
        }
        if (tag === 'input' && node.getAttribute('type') !== 'checkbox') return;
        const clean = document.createElement(tag);
        if (tag === 'a') {
          const noteId = node.getAttribute('data-note-id');
          const attachmentId = node.getAttribute('data-attachment-id');
          const href = node.getAttribute('href') || '';
          if (noteId && findNoteById(noteId)) clean.dataset.noteId = noteId;
          else if (attachmentId && noteAttachmentIds.has(attachmentId)) clean.dataset.attachmentId = attachmentId;
          else if (href) {
            try {
              const protocol = new URL(href, location.href).protocol;
              if (['http:', 'https:', 'mailto:'].includes(protocol)) {
                clean.href = href;
                clean.target = '_blank';
                clean.rel = 'noopener noreferrer';
              }
            } catch (error) {
              console.warn('Skipped an invalid note link:', error);
            }
          }
        }
        if (tag === 'img') {
          const attachmentId = node.getAttribute('data-attachment-id');
          if (!attachmentId || !noteAttachmentIds.has(attachmentId)) return;
          clean.dataset.attachmentId = attachmentId;
          clean.alt = node.getAttribute('alt') || '';
        }
        if (tag === 'input') {
          clean.type = 'checkbox';
          clean.dataset.checklist = 'true';
          if (node.checked || node.hasAttribute('checked')) clean.setAttribute('checked', '');
        }
        appendSafe(node, clean);
        target.appendChild(clean);
      });
    };
    appendSafe(parsed.content, output);
    return output.innerHTML;
  }

  return sanitizeNoteContent;
}
