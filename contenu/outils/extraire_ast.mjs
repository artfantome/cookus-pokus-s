// Lit un script JavaScript (sans exécuter une ligne) et écrit en JSON toutes les constantes de premier niveau dont la valeur est un littéral
// (objets, tableaux, chaînes, nombres, modèles sans ${}) ; les valeurs qui sont du code (fonctions, appels) sont signalées, pas évaluées.
// Écrit aussi toutes les chaînes de texte du script avec la fonction qui les contient.
//   node extraire_ast.mjs script.js sortie_constantes.json sortie_chaines.json
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const acorn = require(join(dirname(fileURLToPath(import.meta.url)), 'vendor', 'acorn.js'));

const [, , entree, sortieConst, sortieChaines] = process.argv;
const src = readFileSync(entree, 'utf8');
const ast = acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'script', locations: true });

const CODE = Symbol('code');
function evalLit(n) {
  switch (n.type) {
    case 'Literal': return n.regex ? { _regex: src.slice(n.start, n.end) } : n.value;
    case 'TemplateLiteral':
      if (n.expressions.length === 0) return n.quasis.map(q => q.value.cooked).join('');
      return { _modele: src.slice(n.start, n.end) };
    case 'UnaryExpression': {
      const v = evalLit(n.argument);
      if (typeof v === 'number' && n.operator === '-') return -v;
      if (typeof v === 'number' && n.operator === '+') return +v;
      if (n.operator === '!' && typeof v !== 'object') return !v;
      return { _code: src.slice(n.start, n.end) };
    }
    case 'BinaryExpression': {
      const a = evalLit(n.left), b = evalLit(n.right);
      if ((typeof a === 'string' || typeof a === 'number') && (typeof b === 'string' || typeof b === 'number')) {
        if (n.operator === '+') return a + b;
        if (typeof a === 'number' && typeof b === 'number') {
          if (n.operator === '-') return a - b;
          if (n.operator === '*') return a * b;
          if (n.operator === '/') return a / b;
        }
      }
      return { _code: src.slice(n.start, n.end) };
    }
    case 'ArrayExpression': return n.elements.map(e => (e ? evalLit(e) : null));
    case 'ObjectExpression': {
      const o = {};
      for (const p of n.properties) {
        if (p.type !== 'Property' || p.computed) { o['_code_' + Object.keys(o).length] = src.slice(p.start, p.end); continue; }
        const k = p.key.type === 'Identifier' ? p.key.name : String(p.key.value);
        o[k] = evalLit(p.value);
      }
      return o;
    }
    case 'Identifier': return n.name === 'undefined' ? null : { _code: n.name };
    default: return { _code: src.slice(n.start, n.end).slice(0, 400) };
  }
}
const aCode = v => v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === 1 && ('_code' in v);

const consts = {};
const info = [];
for (const n of ast.body) {
  if (n.type !== 'VariableDeclaration') continue;
  for (const d of n.declarations) {
    if (!d.id || d.id.type !== 'Identifier' || !d.init) continue;
    const v = evalLit(d.init);
    const nom = d.id.name;
    const code = aCode(v);
    info.push({ nom, genre: n.kind, ligne: d.loc.start.line, litteral: !code, taille: d.end - d.start });
    if (!code) consts[nom] = v;
  }
}
writeFileSync(sortieConst, JSON.stringify({ constantes: consts, liste: info }, null, 1));

// Toutes les chaînes : (fonction englobante, ligne, texte), sauf les chaînes qui sont des marqueurs d'actif (@@asset:…@@) ou des identifiants courts.
const chaines = [];
function walk(n, fn) {
  if (!n || typeof n.type !== 'string') return;
  let cur = fn;
  if (n.type === 'FunctionDeclaration' && n.id) cur = n.id.name;
  if (n.type === 'Literal' && typeof n.value === 'string') chaines.push({ fn: cur, ligne: n.loc.start.line, texte: n.value });
  if (n.type === 'TemplateLiteral') chaines.push({ fn: cur, ligne: n.loc.start.line, texte: n.quasis.map(q => q.value.cooked).join('${…}'), modele: n.expressions.length > 0 });
  for (const k of Object.keys(n)) {
    const v = n[k];
    if (Array.isArray(v)) v.forEach(x => walk(x, cur));
    else if (v && typeof v.type === 'string') walk(v, cur);
  }
}
walk(ast, '(haut du script)');
writeFileSync(sortieChaines, JSON.stringify(chaines, null, 1));
console.log('constantes :', info.length, '· chaînes :', chaines.length);
