#!/usr/bin/env node
/**
 * Translation-leak audit for Jazzify (8 locales: ja, en, de, fr, ko, zh-Hant, it, es).
 *
 * Category A: two-language (ja/en) branches in src/ that make the other 6 locales
 *             fall back to English (or Japanese).
 *   A1 literal  - the branch picks between literal ja/en UI copy
 *   A2 field    - the branch picks an *_en / *En data field for every non-Japanese locale
 *   A3 collapse - the branch collapses the locale to 'en'/'ja' (or 'en-US'/'ja-JP')
 *                 before a translation lookup / Intl formatting
 * Category B: hardcoded English/Japanese text in JSX components under src/ that bypasses t(...).
 * Category C: catalog values in de/fr/ko/zh-Hant/it/es identical to the English value,
 *             minus the documented allowlist (scripts/i18n-leak-allowlist.json).
 *
 * Usage:
 *   node scripts/audit-i18n-leaks.mjs                  # full report, always exit 0
 *   node scripts/audit-i18n-leaks.mjs --strict         # exit 1 if any leak is found
 *   node scripts/audit-i18n-leaks.mjs --check-baseline # exit 1 only on findings not in the baseline
 *   node scripts/audit-i18n-leaks.mjs --update-baseline
 *   node scripts/audit-i18n-leaks.mjs --json           # machine-readable output
 *   node scripts/audit-i18n-leaks.mjs --all            # do not truncate lists
 */
import ts from 'typescript';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = new Set(process.argv.slice(2));
const allowlistPath = join(root, 'scripts', 'i18n-leak-allowlist.json');
const baselinePath = join(root, 'scripts', 'i18n-leak-baseline.json');
const allowlist = JSON.parse(readFileSync(allowlistPath, 'utf8'));

const TARGET_LOCALES = ['de', 'fr', 'ko', 'zh-Hant', 'it', 'es'];
const JP_RE = /[\u3040-\u30ff\u3400-\u9fff]/;

const isTestPath = (rel) => /(^|\/)__tests__\//.test(rel) || /\.(test|spec)\.[cm]?[jt]sx?$/.test(rel);
const walk = (dir, out, exts) => {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '__tests__') continue;
      walk(full, out, exts);
    } else if (exts.test(entry.name) && !entry.name.endsWith('.d.ts')) {
      out.push(full);
    }
  }
  return out;
};
const matchesAny = (rel, patterns) => (patterns ?? []).some((p) => new RegExp(p).test(rel));

const FLAG_NAME = /^(isEnglish\w*|useEnglishUi|isEn|english|isJa|isJapanese\w*|shouldUseEnglishCopy)$/;
const SHORT_FLAG_NAME = /^(en|ja)$/;
const LOCALE_LIKE = /(locale|lang|language)$/i;
const LOCALE_CODES = new Set(['en', 'ja', 'en-US', 'ja-JP', 'en-GB', 'ja_JP', 'en_US']);
const USER_ATTRS = new Set(['placeholder', 'title', 'aria-label', 'alt', 'label', 'aria-description', 'aria-placeholder', 'aria-valuetext']);

const unwrap = (node) => {
  let n = node;
  while (n && (ts.isParenthesizedExpression(n) || ts.isAsExpression(n) || ts.isNonNullExpression(n))) n = n.expression;
  return n;
};

const collectFlagNames = (sf) => {
  const names = new Set();
  const visit = (n) => {
    if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.initializer) {
      const init = n.initializer.getText();
      if (/shouldUseEnglishCopy/.test(init) && (FLAG_NAME.test(n.name.text) || SHORT_FLAG_NAME.test(n.name.text))) {
        names.add(n.name.text);
      }
    }
    if (ts.isParameter(n) && ts.isIdentifier(n.name) && FLAG_NAME.test(n.name.text)) names.add(n.name.text);
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return names;
};

const classifyCondition = (cond, flagNames) => {
  const c = unwrap(cond);
  if (!c) return null;
  if (ts.isPrefixUnaryExpression(c) && c.operator === ts.SyntaxKind.ExclamationToken) {
    const inner = classifyCondition(c.operand, flagNames);
    return inner ? { ...inner, englishWhenTrue: inner.englishWhenTrue === null ? null : !inner.englishWhenTrue } : null;
  }
  if (ts.isIdentifier(c) && (flagNames.has(c.text) || FLAG_NAME.test(c.text))) {
    const japaneseFlag = /^isJa/.test(c.text) || c.text === 'ja';
    return { text: c.text, englishWhenTrue: !japaneseFlag, kind: 'flag' };
  }
  if (ts.isPropertyAccessExpression(c) && FLAG_NAME.test(c.name.text)) {
    return { text: c.getText(), englishWhenTrue: !/^isJa/.test(c.name.text), kind: 'flag' };
  }
  if (ts.isCallExpression(c) && ts.isIdentifier(c.expression) && c.expression.text === 'shouldUseEnglishCopy') {
    return { text: 'shouldUseEnglishCopy(...)', englishWhenTrue: true, kind: 'flag' };
  }
  if (ts.isBinaryExpression(c)) {
    const op = c.operatorToken.kind;
    if (op === ts.SyntaxKind.AmpersandAmpersandToken || op === ts.SyntaxKind.BarBarToken) {
      const text = c.getText();
      // "x !== 'ja' && x !== 'en'" tests FOR the other locales; not a two-language branch.
      if (/!==\s*'ja'/.test(text) && /!==\s*'en'/.test(text)) return null;
      return classifyCondition(c.left, flagNames) || classifyCondition(c.right, flagNames);
    }
    const eq = op === ts.SyntaxKind.EqualsEqualsEqualsToken || op === ts.SyntaxKind.EqualsEqualsToken;
    const neq = op === ts.SyntaxKind.ExclamationEqualsEqualsToken || op === ts.SyntaxKind.ExclamationEqualsToken;
    if (eq || neq) {
      for (const [a, b] of [[c.left, c.right], [c.right, c.left]]) {
        const bb = unwrap(b);
        if (!ts.isStringLiteralLike(bb) || (bb.text !== 'ja' && bb.text !== 'en')) continue;
        const aa = unwrap(a);
        const name = aa.getText();
        if (!(LOCALE_LIKE.test(name) || /preferred_locale$/.test(name))) continue;
        const englishWhenTrue = bb.text === 'ja' ? neq : eq;
        return { text: c.getText(), englishWhenTrue, kind: 'compare' };
      }
    }
  }
  return null;
};

const collectBranchInfo = (branches) => {
  const texts = [];
  const fields = new Set();
  const localeCodes = new Set();
  for (const br of branches) {
    const visit = (m) => {
      if (ts.isJsxAttribute(m) && !USER_ATTRS.has(m.name.getText())) return;
      if (ts.isStringLiteralLike(m) || ts.isJsxText(m) || ts.isNoSubstitutionTemplateLiteral(m)
        || ts.isTemplateHead(m) || ts.isTemplateMiddle(m) || ts.isTemplateTail(m)) {
        const t = m.text.replace(/\s+/g, ' ').trim();
        if (!t) return;
        if (LOCALE_CODES.has(t)) { localeCodes.add(t); return; }
        if (/^https?:\/\//.test(t) || /\.(webp|png|jpg|mp3|mp4|svg)$/.test(t)) return;
        if (JP_RE.test(t) || /[A-Za-z]{2,}/.test(t)) texts.push(t);
        return;
      }
      if (ts.isPropertyAccessExpression(m) || (ts.isIdentifier(m) && !(m.parent && ts.isPropertyAccessExpression(m.parent) && m.parent.name === m))) {
        const nm = ts.isIdentifier(m) ? m.text : m.name.text;
        if (nm && /(_en|_ja|En|Ja)$/.test(nm) && !/^(then|when|open|data|area|media|idea|sea|tea)$/i.test(nm) && nm.length > 2) {
          if (!(m.parent && ts.isCallExpression(m.parent) && m.parent.expression === m)) fields.add(nm);
        }
      }
      ts.forEachChild(m, visit);
    };
    visit(br);
  }
  return { texts, fields: [...fields], localeCodes: [...localeCodes] };
};

const isConditionOfParent = (n) => {
  const p = n.parent;
  if (!p) return false;
  if ((ts.isConditionalExpression(p) || ts.isIfStatement(p)) && p.condition === n) return true;
  if (ts.isBinaryExpression(p) && p.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken) return true;
  if (ts.isParenthesizedExpression(p)) return isConditionOfParent(p);
  return false;
};



const isInLocaleBranch = (node, re) => {
  let child = node;
  let p = node.parent;
  while (p) {
    if (ts.isConditionalExpression(p) && p.condition && re.test(p.condition.getText()) && (child === p.whenTrue)) return true;
    if (ts.isIfStatement(p) && re.test(p.expression.getText()) && child === p.thenStatement) return true;
    child = p;
    p = p.parent;
  }
  return false;
};

const isDevOnly = (node) => {
  let p = node.parent;
  while (p) {
    if ((ts.isConditionalExpression(p) || ts.isIfStatement(p) || (ts.isBinaryExpression(p) && p.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken))
      && /(NODE_ENV\s*===\s*['"]development['"]|import\.meta\.env\.DEV)/.test((p.condition ?? p.left)?.getText() ?? '')) return true;
    p = p.parent;
  }
  return false;
};

const scanBranches = (sf, rel) => {
  const flagNames = collectFlagNames(sf);
  const findings = [];
  const visit = (n) => {
    let cond = null;
    let branches = [];
    let form = '';
    if (ts.isConditionalExpression(n)) { cond = n.condition; branches = [n.whenTrue, n.whenFalse]; form = 'ternary'; }
    else if (ts.isIfStatement(n)) { cond = n.expression; branches = [n.thenStatement, n.elseStatement].filter(Boolean); form = 'if'; }
    else if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken && !isConditionOfParent(n)) {
      cond = n.left; branches = [n.right]; form = '&&';
    }
    if (cond) {
      const info = classifyCondition(cond, flagNames);
      if (info) {
        const b = collectBranchInfo(branches);
        let sub = null;
        if (b.texts.length > 0) sub = 'A1';
        else if (b.fields.length > 0) sub = 'A2';
        else if (b.localeCodes.length > 0) sub = 'A3';
        if (sub) {
          const line = sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
          const snippet = n.getText().replace(/\s+/g, ' ').slice(0, 180);
          findings.push({
            category: sub,
            file: rel,
            line,
            condition: info.text,
            form,
            englishBranch: b.texts.slice(0, 4),
            branchTexts: b.texts,
            fields: b.fields,
            localeCodes: b.localeCodes,
            snippet,
            devOnly: isDevOnly(n),
            optionalLocaleFallback: sub === 'A3' && (() => { let c = n; let pp = n.parent; while (pp && ts.isParenthesizedExpression(pp)) { c = pp; pp = pp.parent; } return !!pp && ts.isBinaryExpression(pp) && pp.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken && pp.right === c; })(),
          });
        }
      }
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return findings;
};

const scanJsx = (sf, rel) => {
  const findings = [];
  const push = (node, kind, text) => {
    const t = text.replace(/\s+/g, ' ').trim();
    if (!t) return;
    if (!(JP_RE.test(t) || /[A-Za-z]{2,}/.test(t))) return;
    if (/@keyframes|^&[a-z]+;$/.test(t)) return;
    findings.push({ category: 'B', file: rel, line: sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1, kind, text: t.slice(0, 120), japanese: JP_RE.test(t), devOnly: isDevOnly(node), localizedInline: isInLocaleBranch(node, /\b(isFrench|isGerman)\b/) });
  };
  const visit = (n) => {
    if (ts.isJsxText(n)) push(n, 'text', n.text);
    if (ts.isJsxAttribute(n) && USER_ATTRS.has(n.name.getText()) && n.initializer) {
      if (ts.isStringLiteral(n.initializer)) push(n, 'attr:' + n.name.getText(), n.initializer.text);
      else if (ts.isJsxExpression(n.initializer) && n.initializer.expression && ts.isStringLiteralLike(n.initializer.expression)) {
        push(n, 'attr:' + n.name.getText(), n.initializer.expression.text);
      }
    }
    if (ts.isJsxExpression(n) && n.expression && ts.isStringLiteralLike(n.expression) && n.parent
      && (ts.isJsxElement(n.parent) || ts.isJsxFragment(n.parent))) {
      push(n, 'expr', n.expression.text);
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return findings;
};

const stripPlaceholders = (s) => s.replace(/\{\{\s*[a-zA-Z0-9_]+\s*\}\}/g, ' ');
const isNonLinguistic = (value) => {
  const stripped = stripPlaceholders(value).trim();
  if (!stripped) return true;
  if (!/\p{L}/u.test(stripped)) return true;
  if (/^(https?:\/\/|mailto:)/i.test(stripped) || /^[\w.+-]+@[\w-]+\.[\w.]+$/.test(stripped)) return true;
  if (/^(s|sec|min|h|ms|M|Ep\.?|x)$/i.test(stripped.replace(/[^A-Za-z.]/g, '')) && stripped.length <= 8) return true;
  if (/^[A-G][#b♯♭]?(m|maj|min|dim|aug|sus|add)?\d*[^\s]*$/.test(stripped) && /\d|maj|dim|sus|aug/.test(stripped)) return true;
  return false;
};

const scanCatalogs = () => {
  const dir = join(root, 'src', 'i18n', 'catalogs');
  const enDir = join(dir, 'en');
  const shared = new Set(allowlist.sharedIdenticalValues ?? []);
  const perLocale = allowlist.identicalOkByLocale ?? {};
  const identical = [];
  const allowed = [];
  for (const file of readdirSync(enDir).filter((f) => f.endsWith('.json')).sort()) {
    const en = JSON.parse(readFileSync(join(enDir, file), 'utf8'));
    for (const locale of TARGET_LOCALES) {
      const p = join(dir, locale, file);
      if (!existsSync(p)) continue;
      const target = JSON.parse(readFileSync(p, 'utf8'));
      for (const [key, enValue] of Object.entries(en)) {
        if (typeof enValue !== 'string' || target[key] !== enValue) continue;
        const entry = { category: 'C', locale, namespace: file.replace(/\.json$/, ''), key, value: enValue };
        if (isNonLinguistic(enValue)) { allowed.push({ ...entry, reason: 'non-linguistic' }); continue; }
        if (shared.has(enValue.trim())) { allowed.push({ ...entry, reason: 'shared term' }); continue; }
        if ((perLocale[locale] ?? []).includes(enValue.trim())) { allowed.push({ ...entry, reason: 'cognate/loanword in ' + locale }); continue; }
        identical.push(entry);
      }
    }
  }
  return { identical, allowed };
};

const sourceFiles = walk(join(root, 'src'), [], /\.(ts|tsx)$/).filter((f) => !isTestPath(relative(root, f)));
const branchFindings = [];
const jsxFindings = [];
const excluded = { A: [], B: [] };
for (const file of sourceFiles) {
  const rel = relative(root, file).split('\\').join('/');
  if (rel.startsWith('src/i18n/catalogs/')) continue;
  const src = readFileSync(file, 'utf8');
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const branches = scanBranches(sf, rel);
  if (matchesAny(rel, allowlist.excludeFromBranchScan)) excluded.A.push(...branches);
  else branchFindings.push(...branches);
  if (file.endsWith('.tsx')) {
    const jsx = scanJsx(sf, rel);
    const ignore = allowlist.jsxIgnoreText ?? [];
    const kept = jsx.filter((j) => !ignore.includes(j.text));
    if (matchesAny(rel, allowlist.excludeFromJsxScan)) excluded.B.push(...kept);
    else jsxFindings.push(...kept);
  }
}
const catalogs = scanCatalogs();

// ---- post filters: drop branches that cannot leak a translation ----
const LOCALE_VAR = /\b\w*(locale|Locale)\b/;
const INTERNAL_TOKENS = new Set(allowlist.branchIgnoreInternalTokens ?? []);
const isPunctOnly = (t) => !/[\p{L}\p{N}]/u.test(t);
const branchDropReason = (f) => {
  if (f.devOnly) return 'development-only debug UI';
  if (f.category === 'A1') {
    const texts = f.branchTexts ?? [];
    if (texts.length > 0 && texts.every(isPunctOnly)) return 'punctuation only';
    if (texts.length > 1 && new Set(texts).size === 1) return 'same text in both languages';
    if (texts.length > 0 && texts.every((t) => INTERNAL_TOKENS.has(t))) return 'internal token (not UI copy)';
  }
  if (f.category === 'A3') {
    // e.g. `isEnglishCopy ? (resolvedLocale === 'ja' ? 'en' : resolvedLocale) : 'ja'` keeps de/fr/...
    if (/\?\s*\w*(locale|Locale)\b/.test(f.snippet) || /:\s*\w*(locale|Locale)\s*[;)}\]]?\s*$/.test(f.snippet)
      || /:\s*\w*(locale|Locale)\b/.test(f.snippet.replace(/\?\?/g, ''))) return 'preserves the active locale';
  }
  return null;
};
const ignoredBranches = [];
const filterBranches = (list) => list.filter((f) => {
  const reason = branchDropReason(f);
  if (reason) ignoredBranches.push({ ...f, reason });
  return !reason;
});
const filterJsx = (list) => list.filter((f) => {
  if (f.devOnly) { ignoredBranches.push({ ...f, reason: 'development-only debug UI' }); return false; }
  if (f.localizedInline) { ignoredBranches.push({ ...f, reason: 'inline fr/de translation' }); return false; }
  return true;
});

const fingerprint = (f) => {
  if (f.category === 'C') return 'C|' + f.locale + '|' + f.namespace + '|' + f.key + '|' + f.value;
  if (f.category === 'B') return 'B|' + f.file + '|' + f.kind + '|' + f.text;
  return f.category + '|' + f.file + '|' + f.snippet;
};
const keptBranches = filterBranches(branchFindings);
excluded.A = filterBranches(excluded.A);
const keptJsx = filterJsx(jsxFindings);
excluded.B = filterJsx(excluded.B);
const allFindings = [...keptBranches, ...keptJsx, ...catalogs.identical];
const counts = new Map();
const withIds = allFindings.map((f) => {
  const base = fingerprint(f);
  const n = (counts.get(base) ?? 0) + 1;
  counts.set(base, n);
  return { ...f, id: n > 1 ? base + '#' + n : base };
});

if (args.has('--update-baseline')) {
  const ids = withIds.map((f) => f.id).sort();
  writeFileSync(baselinePath, JSON.stringify({
    note: 'Known translation leaks at baseline time. verify:i18n fails only on findings NOT listed here. Remove entries as leaks are fixed; do not add new leaks.',
    generatedAt: new Date().toISOString(),
    count: ids.length,
    findings: ids,
  }, null, 2) + '\n');
  process.stdout.write('Baseline written: ' + ids.length + ' finding(s) -> scripts/i18n-leak-baseline.json\n');
  process.exit(0);
}

const baseline = existsSync(baselinePath) ? new Set(JSON.parse(readFileSync(baselinePath, 'utf8')).findings ?? []) : null;
const regressions = baseline ? withIds.filter((f) => !baseline.has(f.id)) : withIds;
const fixedSinceBaseline = baseline ? [...baseline].filter((id) => !withIds.some((f) => f.id === id)) : [];

if (args.has('--json')) {
  process.stdout.write(JSON.stringify({ findings: withIds, allowedCatalogValues: catalogs.allowed, excluded, regressions: regressions.map((r) => r.id) }, null, 2) + '\n');
} else {
  const limit = args.has('--all') ? Infinity : 12;
  const groupBy = (arr, fn) => {
    const m = new Map();
    for (const x of arr) { const k = fn(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x); }
    return m;
  };
  const out = [];
  const A = withIds.filter((f) => f.category.startsWith('A'));
  out.push('=== Category A: ja/en two-language branches (' + A.length + ') ===');
  for (const sub of ['A1', 'A2', 'A3']) {
    const list = A.filter((f) => f.category === sub);
    const label = { A1: 'literal ja/en copy', A2: 'picks *_en / *En data field', A3: 'collapses locale to en/ja' }[sub];
    const fb = list.filter((f) => f.optionalLocaleFallback).length;
    out.push('-- ' + sub + ' ' + label + ': ' + list.length + ' in ' + new Set(list.map((f) => f.file)).size + ' file(s)' + (sub === 'A3' ? ' (' + fb + ' are fallbacks used only when an optional locale argument is omitted)' : ''));
    const groups = [...groupBy(list, (f) => f.file)].sort((a, b) => b[1].length - a[1].length);
    for (const [file, items] of groups) {
      out.push('  ' + String(items.length).padStart(3) + '  ' + file);
      for (const it of items.slice(0, limit)) out.push('       L' + it.line + (it.optionalLocaleFallback ? ' [fallback only when locale arg omitted]' : '') + ': ' + it.snippet.slice(0, 150));
      if (items.length > limit) out.push('       ... ' + (items.length - limit) + ' more');
    }
  }
  const B = withIds.filter((f) => f.category === 'B');
  out.push('', '=== Category B: hardcoded JSX text (' + B.length + ', Japanese ' + B.filter((f) => f.japanese).length + ') ===');
  for (const [file, items] of [...groupBy(B, (f) => f.file)].sort((a, b) => b[1].length - a[1].length)) {
    out.push('  ' + String(items.length).padStart(3) + '  ' + file);
    for (const it of items.slice(0, limit)) out.push('       L' + it.line + ' [' + it.kind + '] ' + JSON.stringify(it.text));
  }
  const C = withIds.filter((f) => f.category === 'C');
  out.push('', '=== Category C: catalog values identical to English (' + C.length + '; ' + catalogs.allowed.length + ' identical values allowed) ===');
  for (const locale of TARGET_LOCALES) {
    const list = C.filter((f) => f.locale === locale);
    const byNs = [...groupBy(list, (f) => f.namespace)].map(([ns, items]) => ns + ':' + items.length).join(', ');
    out.push('-- ' + locale + ': ' + list.length + (byNs ? ' (' + byNs + ')' : ''));
    for (const it of list) out.push('     ' + it.namespace + '/' + it.key + ' = ' + JSON.stringify(it.value));
  }
  out.push('', 'Excluded as ja/en-only admin/internal/dev: A=' + excluded.A.length + ', B=' + excluded.B.length);
  if (baseline) {
    out.push('Baseline: ' + baseline.size + ' known finding(s); new since baseline: ' + regressions.length + '; fixed since baseline: ' + fixedSinceBaseline.length);
    for (const r of regressions) out.push('  NEW ' + r.id);
  }
  process.stdout.write(out.join('\n') + '\n');
}

if (args.has('--strict') && withIds.length > 0) process.exit(1);
if (args.has('--check-baseline')) {
  if (!baseline) {
    process.stderr.write('ERROR: scripts/i18n-leak-baseline.json is missing.\n');
    process.exit(1);
  }
  if (regressions.length > 0) {
    for (const r of regressions) process.stderr.write('ERROR: new translation leak: ' + r.id + '\n');
    process.stderr.write('ERROR: ' + regressions.length + ' new i18n leak(s). Run "npm run audit:i18n" for the full report.\n');
    process.exit(1);
  }
}
process.exit(0);
