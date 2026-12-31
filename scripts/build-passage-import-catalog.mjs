// Compact offline Bible text and reference metadata; the extension uses the website's exact extractor.
import { readFileSync, writeFileSync } from 'node:fs';
import vm from 'node:vm';
const root = new URL('../', import.meta.url);
const source = readFileSync(new URL('assets/bible-app.js', root), 'utf8');
const context = vm.createContext({ window: {} });
vm.runInContext(source.slice(source.indexOf('const bookDefinitions'), source.indexOf('const oldTestamentBooks'))
  + source.slice(source.indexOf('function buildBookAliases()'), source.indexOf('async function initializeBibleData()'))
  + '\nglobalThis.aliases = buildBookAliases();', context);
vm.runInContext(readFileSync(new URL('assets/supabase-config.js', root), 'utf8'), context);
vm.runInContext(source.slice(source.indexOf('const bibleProviders ='), source.indexOf('const translationCodes =')) + '\nglobalThis.languages = Object.entries(bibleLanguages); globalThis.shareTranslations = translations; globalThis.shareProviders = bibleProviders;', context);
const offline = context.shareTranslations.filter(item => context.shareProviders[item.provider].type === 'bundled');
const available = new Map();
const css = readFileSync(new URL('assets/bible-app.css', root), 'utf8');
const highlightNames = JSON.parse(source.match(/const highlightColors = (\[[^;]+\]);/)[1]);
// Byte ranges into the containing app's offline Bibles avoid a second copy of Scripture.
function chapterRanges(code) {
  const bytes = readFileSync(new URL(`assets/bibles/${code}.js`, root));
  const scope = { window: {} };
  vm.runInNewContext(bytes.toString(), scope);
  let cursor = 0;
  return Object.fromEntries(Object.entries(scope.window[`BIGSCREEN_BIBLE_${code}`].chapters).map(([key, chapter]) => {
    const json = Buffer.from(JSON.stringify(chapter));
    const start = bytes.indexOf(json, cursor);
    if (start < 0 || chapter.title !== key) throw new Error(`Cannot index ${code} ${key}`);
    cursor = start + json.length;
    const ref = key.replace(/^Psalms /, 'Psalm ');
    if (!available.has(ref)) available.set(ref, new Set());
    for (const verse of chapter.verses) available.get(ref).add(verse.n);
    return [ref, [start, json.length]];
  }));
}
writeFileSync(new URL('assets/bibles/book-aliases.json', root), JSON.stringify(context.aliases, null, 2) + '\n');
const catalog = {
  highlights: highlightNames.map(value => ({ value, name: value[0].toUpperCase() + value.slice(1), hex: css.match(new RegExp('\\.highlight-swatch\\.highlight-' + value + ' \\{\\s*background: (#[a-f0-9]+);'))[1] })),
  languages: context.languages,
  ranges: Object.fromEntries(offline.map(({ code }) => [code, chapterRanges(code)])),
  validation: Object.fromEntries([...available].map(([key, numbers]) => [key, { verses: [...numbers].sort((a,b) => a-b).map(n => ({ n })) }])),
  online: { ...context.window.BigScreenBibleSupabase,
    translations: context.shareTranslations
      .map(item => ({ ...item, endpoint: context.shareProviders[item.provider].edgeFunction || '', tracksFums: !!context.shareProviders[item.provider].tracksFums })),
  },
  aliases: context.aliases,
};
writeFileSync(new URL('ios/App/PassageShare/passage-import-catalog.json', root), JSON.stringify(catalog) + '\n');
console.log('Bundled passage reference metadata for the iOS share extension.');
