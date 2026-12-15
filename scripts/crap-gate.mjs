#!/usr/bin/env node
/**
 * Garde-fou de complexité × couverture (score CRAP) pour la CI.
 *
 * Le score vient de crapper (https://github.com/unclebob/crapper), lancé avant
 * ce script : il écrit `.metrics/crap.edn`, une entrée par fonction.
 *
 *   CRAP = CC² × (1 − couverture)³ + CC
 *
 * Le code existant dépasse largement les seuils (onRequestPost de l'admin :
 * CC 121, 0 % couvert). Un seuil global bloquerait donc toutes les PR. Ce
 * script applique un CLIQUET à la place :
 *
 *   - une fonction NOUVELLE (absente de la baseline) doit rester sous
 *     MAX_NEW (30, la borne « complexe et peu testé » de crapper) ;
 *   - une fonction EXISTANTE ne doit pas dépasser son score de la baseline
 *     (tolérance TOLERANCE pour l'arrondi de la couverture) ;
 *   - une fonction qui s'améliore est signalée : régénérer la baseline pour
 *     verrouiller le gain.
 *
 * Usage :
 *   node scripts/crap-gate.mjs                    # vérifie
 *   node scripts/crap-gate.mjs --write-baseline   # fige l'état actuel
 *   --max-new <n>        plafond des nouvelles fonctions (défaut 30 ; 10 sur un code sain)
 *   --metrics <dossier>  dossier où crapper a écrit .metrics/ (défaut : racine)
 *
 * Modèle commun : cedric-foundation, « Qualité du code — quality gates ».
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const maxNewArg = process.argv.indexOf("--max-new");
const MAX_NEW = maxNewArg > 0 ? Number(process.argv[maxNewArg + 1]) : 30;
const TOLERANCE = 0.5;

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const metricsArg = process.argv.indexOf("--metrics");
const metricsRoot = metricsArg > 0 ? resolve(root, process.argv[metricsArg + 1]) : root;
const metricsPath = join(metricsRoot, ".metrics", "crap.edn");
const baselinePath = join(here, "crap-baseline.json");

function readEntries() {
  if (!existsSync(metricsPath)) {
    console.error(`✗ ${metricsPath} introuvable : lancer crapper avant ce script.`);
    process.exit(1);
  }
  const edn = readFileSync(metricsPath, "utf8");
  const entry = /\{:name "([^"]+)", :namespace "([^"]+)", :complexity (\d+), :coverage ([\d.]+|nil), :crap ([\d.]+|nil)\}/g;
  const scores = {};
  for (const [, name, namespace, , , crap] of edn.matchAll(entry)) {
    if (crap === "nil") {
      console.error("✗ crapper a tourné sans couverture (--no-coverage) : score CRAP absent.");
      process.exit(1);
    }
    const key = `${namespace}#${name}`;
    scores[key] = Math.max(scores[key] ?? 0, Number(crap));
  }
  if (Object.keys(scores).length === 0) {
    console.error("✗ Aucune entrée lue dans .metrics/crap.edn (format inattendu ?).");
    process.exit(1);
  }
  return scores;
}

const current = readEntries();

if (process.argv.includes("--write-baseline")) {
  const sorted = Object.fromEntries(
    Object.entries(current)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, crap]) => [key, Math.round(crap * 10) / 10]),
  );
  writeFileSync(baselinePath, `${JSON.stringify(sorted, null, 2)}\n`);
  console.log(`✓ Baseline écrite : ${Object.keys(sorted).length} fonctions.`);
  process.exit(0);
}

const baseline = existsSync(baselinePath) ? JSON.parse(readFileSync(baselinePath, "utf8")) : {};
const failures = [];
const improved = [];

for (const [key, crap] of Object.entries(current)) {
  const before = baseline[key];
  if (before === undefined) {
    if (crap >= MAX_NEW) failures.push(`${key} : nouvelle fonction à CRAP ${crap.toFixed(1)} (max ${MAX_NEW})`);
  } else if (crap > before + TOLERANCE) {
    failures.push(`${key} : CRAP ${before} → ${crap.toFixed(1)} (régression)`);
  } else if (crap < before - TOLERANCE) {
    improved.push(`${key} : ${before} → ${crap.toFixed(1)}`);
  }
}

if (improved.length) {
  console.log(`↓ ${improved.length} fonction(s) améliorée(s) — lancer --write-baseline pour verrouiller :`);
  for (const line of improved) console.log(`  ${line}`);
}

if (failures.length) {
  console.error(`✗ ${failures.length} fonction(s) hors cliquet CRAP :`);
  for (const line of failures) console.error(`  ${line}`);
  console.error("Découper la fonction, la tester, ou les deux (voir ub-mode / crapper).");
  process.exit(1);
}

console.log(`✓ CRAP : ${Object.keys(current).length} fonctions, aucune régression.`);
