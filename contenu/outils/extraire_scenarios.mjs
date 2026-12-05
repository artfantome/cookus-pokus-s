// Lit les fonctions « scénario » du jeu (level, rouge, lune, mot, boss, coeurs, interlude, farming, epilogue…) SANS les exécuter
// et écrit, pour chacune, la suite ordonnée de ce qui se passe : paroles (say), choix (ask), cartes d'arcane, appels aux mini-jeux,
// tests (if) avec leurs branches, et tout autre code avec les textes qu'il contient. Aucun mot n'est ajouté : tout est lu dans le code.
//   node extraire_scenarios.mjs script.js dossier_sortie
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const acorn = require(join(dirname(fileURLToPath(import.meta.url)), 'vendor', 'acorn.js'));
const [, , entree, dossier] = process.argv;
const src = readFileSync(entree, 'utf8');
const ast = acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'script', locations: true });
const S = n => src.slice(n.start, n.end);
const texte = n => {
  if (!n) return null;
  if (n.type === 'Literal') return n.value;
  if (n.type === 'TemplateLiteral') return n.quasis.map((q, i) => q.value.cooked + (n.expressions[i] ? '${' + S(n.expressions[i]) + '}' : '')).join('');
  if (n.type === 'BinaryExpression' && n.operator === '+') { const a = texte(n.left), b = texte(n.right); if (typeof a === 'string' && typeof b === 'string') return a + b; }
  return { _code: S(n).slice(0, 200) };
};
const chaines = n => { const o = []; (function w(x) { if (!x || typeof x.type !== 'string') return; if (x.type === 'Literal' && typeof x.value === 'string' && x.value.length > 1) o.push(x.value); if (x.type === 'TemplateLiteral') o.push(x.quasis.map(q => q.value.cooked).join('${…}')); for (const k of Object.keys(x)) { const v = x[k]; if (Array.isArray(v)) v.forEach(w); else if (v && typeof v.type === 'string') w(v); } })(n); return o; };
const VERBES = new Set(['say', 'ask', 'card', 'unlock', 'beep', 'go', 'pxScene', 'progGame', 'climb', 'dodge', 'map', 'rouge', 'lune', 'mot', 'boss', 'coeurs', 'interlude', 'farming', 'epilogue', 'level', 'musFade', 'themeSync', 'creditsPlay', 'shake', 'sleep', 'wait', 'rrOff', 'save']);
const appelsDans = n => { const o = []; (function w(x) { if (!x || typeof x.type !== 'string') return; if (x.type === 'CallExpression' && x.callee.type === 'Identifier' && VERBES.has(x.callee.name)) o.push(x); if (x.type === 'FunctionExpression' || x.type === 'ArrowFunctionExpression') return; for (const k of Object.keys(x)) { const v = x[k]; if (Array.isArray(v)) v.forEach(w); else if (v && typeof v.type === 'string') w(v); } })(n); return o; };

function appel(c) {
  const f = c.callee.name, a = c.arguments;
  if (f === 'say') return { t: 'say', texte: texte(a[0]), qui: a[1] ? texte(a[1]) : null };
  if (f === 'ask') return { t: 'ask', choix: a[0] && a[0].type === 'ArrayExpression' ? a[0].elements.map(texte) : { _code: a[0] ? S(a[0]) : '' } };
  if (f === 'card') return { t: 'carte', id: a[0] ? texte(a[0]) : null };
  if (f === 'unlock') return { t: 'arcane', numero: a[0] ? texte(a[0]) : null };
  return { t: 'appel', fn: f, args: a.map(x => S(x).slice(0, 160)) };
}
function bloc(n) {
  if (!n) return [];
  if (n.type === 'BlockStatement') return n.body.flatMap(inst);
  return inst(n);
}
function inst(n) {
  if (n.type === 'IfStatement') return [{ t: 'si', test: S(n.test).slice(0, 160), alors: bloc(n.consequent), sinon: bloc(n.alternate) }];
  if (n.type === 'ForStatement' || n.type === 'WhileStatement' || n.type === 'ForOfStatement') return [{ t: 'boucle', tete: S(n).split('{')[0].slice(0, 120), corps: bloc(n.body) }];
  if (n.type === 'BlockStatement') return n.body.flatMap(inst);
  if (n.type === 'TryStatement') return bloc(n.block);
  if (n.type === 'SwitchStatement') return n.cases.map(c => ({ t: 'cas', test: c.test ? S(c.test) : 'défaut', corps: c.consequent.flatMap(inst) }));
  const cs = appelsDans(n);
  const out = cs.map(appel);
  const reste = chaines(n).filter(t => !out.some(o => o.texte === t || (o.choix && Array.isArray(o.choix) && o.choix.includes(t)) || (o.args && o.args.join(' ').includes(t)) || o.id === t || o.numero === t) && (t.length > 8 || /\s/.test(t)));
  const affecte = n.type === 'VariableDeclaration' ? n.declarations.map(d => d.id.name).filter(Boolean) : [];
  if (affecte.length && out.length) out[0].resultat = affecte[0];
  if (!cs.length || reste.length) out.push({ t: 'code', src: S(n).replace(/\s+/g, ' ').slice(0, 240), textes: reste });
  return out.filter(o => o.t !== 'code' || o.textes.length || !cs.length);
}
mkdirSync(dossier, { recursive: true });
const rapport = [];
for (const n of ast.body) {
  if (n.type !== 'FunctionDeclaration' || !n.id) continue;
  const etapes = bloc(n.body);
  const nbTextes = JSON.stringify(etapes).length;
  const dit = JSON.stringify(etapes).match(/"t":"say"/g)?.length || 0;
  if (n.async || dit > 0) {
    writeFileSync(join(dossier, n.id.name + '.json'), JSON.stringify({ fonction: n.id.name, ligne: n.loc.start.line, asynchrone: n.async, etapes }, null, 1));
    rapport.push({ fonction: n.id.name, paroles: dit, octets: nbTextes });
  }
}
console.log('scénarios :', rapport.map(r => r.fonction + '(' + r.paroles + ')').join(' '));
