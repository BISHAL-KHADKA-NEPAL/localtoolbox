// Find all style attributes and <style> tags in built HTML
import { readFileSync } from 'fs';

const html = readFileSync('dist/text/format-json/index.html', 'utf-8');
const styleAttrs = html.match(/style="[^"]*"/gi) || [];
const styleTags = html.match(/<style[\s\S]*?<\/style>/gi) || [];

console.log('style attributes found:', styleAttrs.length);
styleAttrs.slice(0, 10).forEach((s) => console.log('  ', s.slice(0, 120)));
console.log('inline <style> tags found:', styleTags.length);
styleTags.forEach((s) => console.log('  ', s.slice(0, 120).replace(/\n/g, ' ')));
