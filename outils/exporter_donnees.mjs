// Exporte les données du jeu en JSON, lisible par n'importe quel moteur (Godot, Unity...).
//   node outils/exporter_donnees.mjs        ->  donnees/config.json, salles.json, chants.json, arcanes_publics.json
// Les sources web (src/config.js, data/rooms.js, src/magic.js, data/arcanes.js) restent la référence tant que le jeu web existe ;
// une fois le travail passé dans un moteur, les fichiers de donnees/ deviennent la référence et se modifient directement.
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import * as C from '../src/config.js';
import { ROOMS } from '../data/rooms.js';
import { CHANTS, QUALITY, NOTE } from '../src/magic.js';
import { ARCANES } from '../data/arcanes.js';

const ici = dirname(fileURLToPath(import.meta.url));
const sortie = join(ici, '..', 'donnees');
mkdirSync(sortie, { recursive: true });

const ecrire = (nom, obj) => writeFileSync(join(sortie, nom), JSON.stringify(obj, null, 1) + '\n', 'utf-8');

// constantes : tout ce que config.js exporte, hors DEFAULTS et RANGES qui ont leur propre rubrique
const constantes = {};
for (const [k, v] of Object.entries(C)) { if (k !== 'DEFAULTS' && k !== 'RANGES') constantes[k] = v; }
ecrire('config.json', { constantes, defaults: C.DEFAULTS, ranges: C.RANGES });

ecrire('salles.json', ROOMS);
ecrire('chants.json', { chants: CHANTS, qualite: QUALITY, notes: NOTE });
ecrire('arcanes_publics.json', ARCANES);

console.log('donnees/ écrit : config.json (%d constantes, %d réglages), salles.json (%d salles), chants.json (%d chants), arcanes_publics.json (%d titres)',
  Object.keys(constantes).length, Object.keys(C.DEFAULTS).length, ROOMS.length, CHANTS.length, Object.keys(ARCANES).length);
