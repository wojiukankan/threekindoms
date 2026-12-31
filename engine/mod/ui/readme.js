import { h, modal } from '../../ui/components/ui.js';
import { locale, t } from '../../i18n/i18n.js';
import { scopedText } from '../../i18n/bundle-hant.js';
import { rawText } from '../../i18n/lang.js';

const local = value => typeof value === 'string' ? value :
  value?.[locale()] || value?.['zh-Hans'] || value?.en || '';

// README files can come from ZIPs. Keep HTML literal, and show only the label
// of links and images so opening the panel never requests external content.
function inline(item, text) {
  const nodes = [];
  let pos = 0;
  const tokens = /`([^`]+)`|!?\[([^\[\]]*)\]\([^)]*\)|\*\*([^*]+)\*\*|\*([^*]+)\*|~~([^~]+)~~/g;
  for (const match of text.matchAll(tokens)) {
    const [token, code, label, bold, italic, strike] = match;
    if (match.index > pos) nodes.push(scopedText(item, text.slice(pos, match.index)));
    if (code) nodes.push(h('code', {}, rawText(code)));
    else if (label != null) nodes.push(scopedText(item, label));
    else nodes.push(h(bold ? 'strong' : italic ? 'em' : 'del', {}, scopedText(item, bold || italic || strike)));
    pos = match.index + token.length;
  }
  if (pos < text.length) nodes.push(scopedText(item, text.slice(pos)));
  return nodes;
}

const cells = line => line.trim().replace(/^\||\|$/g, '').split('|').map(cell => cell.trim());

function article(item, title, source) {
  const body = h('article', { class:'mod-readme', tabindex:0 });
  const lines = source.split(/\r?\n/);
  const row = (line, tag) => h('tr', {}, cells(line).map(cell => h(tag, {}, inline(item, cell))));
  let block;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) { block = null; continue; }
    const heading = line.match(/^(#{1,6})\s+(.+)$/);
    const bullet = line.match(/^([-*+]|\d+[.)])\s+(.+)$/);
    const fence = line.match(/^(```|~~~)/);
    if (fence) {
      const start = ++i;
      while (i < lines.length && !lines[i].trim().startsWith(fence[1])) i++;
      body.append(h('pre', {}, h('code', {}, rawText(lines.slice(start, i).join('\n')))));
    } else if (heading) {
      if (i === 0 && heading[1] === '#' && title.endsWith(heading[2])) continue;
      body.append(h('h' + heading[1].length, {}, inline(item, heading[2])));
    } else if (line.includes('|') && lines[i+1]?.includes('|') &&
        cells(lines[i+1]).every(cell => /^:?-{3,}:?$/.test(cell))) {
      const rows = h('tbody');
      body.append(h('div', { class:'mod-readme-table' }, h('table', {}, h('thead', {}, row(line, 'th')), rows)));
      i++;
      while (lines[i+1]?.includes('|')) rows.append(row(lines[++i], 'td'));
    } else if (/^(-{3,}|\*{3,}|_{3,})$/.test(line)) {
      body.append(h('hr'));
    } else {
      const tag = bullet ? (/\d/.test(bullet[1]) ? 'ol' : 'ul') : line.startsWith('>') ? 'blockquote' : 'p';
      if (block?.localName !== tag) body.append(block = h(tag));
      if (bullet) block.append(h('li', {}, inline(item, bullet[2])));
      else {
        if (block.childNodes.length) block.append(' ');
        for (const node of inline(item, line.replace(/^>\s?/, ''))) block.append(node);
      }
      continue;
    }
    block = null;
  }
  return body;
}

export async function showReadme(item) {
  const title = local(item.name) || item.id;
  let source;
  try { source = (await item.readme?.())?.trim(); }
  catch { /* The short description is available even when a README is missing. */ }
  const body = article(item, title, source || local(item.description) || title);
  return modal(scopedText(item, title), close => [
    body,
    h('div', { class:'foot' }, h('button', { class:'btn', onclick:() => close(null) }, t('plugins.back'))),
  ], { id:'mod-readme', label:title, focus:() => body });
}
