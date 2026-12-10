#!/usr/bin/env node
// 工厂装配器：manifest → 可构建的 Expo 工程
// 用法：
//   node tools/scaffold.mjs --manifest manifests/overtimeexact.json --out ../项目/overtimeexact/代码
//   node tools/scaffold.mjs --manifest manifests/overtimeexact.json --check
'use strict';

import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync } from 'node:fs';
import { resolve, join, basename, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const FACTORY = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PROJECTS = resolve(FACTORY, '..', '项目');

const DESIGN_SYSTEMS = ['dense', 'ledger', 'lite'];
const VAGUE_WORDS = ['工具箱', '万能', 'all in one', 'everything', 'multi tool', '多功能', '合集'];
// 硬件能力白名单：只允许我们真的能交付、也验得完的能力（见 立项闸门-v2 第五节）
const HW_ALLOWED = ['camera', 'vision', 'speech', 'motion', 'location', 'arkit', 'roomplan', 'objectcapture', 'nfc-tag', 'ble'];
// 明确不做：写了就拒，避免把做不到的东西写进立项
const HW_FORBIDDEN = ['uwb', 'ir', 'infrared', 'nfc-payment', 'nfc-access', 'bluetooth-classic', 'mfi'];

function fail(code, msg) {
  return { code, msg };
}

function validate(man) {
  const errs = [];
  const warns = [];
  const need = (path, code, cond, msg) => {
    if (!cond) errs.push(fail(code, `${path}：${msg}`));
  };
  const s = (v) => (typeof v === 'string' ? v.trim() : '');

  need('slug', 'E001', /^[a-z][a-z0-9-]{2,29}$/.test(s(man.slug)), '必填，小写字母数字连字符，3–30 字符');
  need('displayName', 'E001', s(man.displayName).length >= 3 && s(man.displayName).length <= 30, '必填，3–30 字符');
  need('bundleId', 'E001', /^com\.lixing\.[a-z0-9]+$/.test(s(man.bundleId)), '必须 com.lixing.<slug>');
  need('category', 'E001', s(man.category).length > 0, '必填，App Store 主类别');
  need('designSystem', 'E112', DESIGN_SYSTEMS.includes(s(man.designSystem)), `必须是 ${DESIGN_SYSTEMS.join('/')}`);

  const price = man.price && man.price.usd;
  need('price.usd', 'E101', typeof price === 'number' && price >= 2.99 && price <= 6.99, '一次性买断价必须在 2.99–6.99 之间');

  const jtbd = s(man.jobToBeDone);
  need('jobToBeDone', 'E102', jtbd.length >= 20, '必填，一句话说清给谁解决哪件事（≥20 字）');
  if (VAGUE_WORDS.some((w) => jtbd.toLowerCase().includes(w))) {
    errs.push(fail('E102', 'jobToBeDone：出现“工具箱/万能/合集”类表述，违反“一记录一用途”'));
  }
  need('targetUser', 'E001', s(man.targetUser).length >= 4, '必填，具体人群');

  // 内核
  const k = man.kernel || {};
  need('kernel.entry', 'E105', s(k.entry) && existsSync(resolve(FACTORY, s(k.entry))), '内核文件不存在');
  need('kernel.test', 'E106', s(k.test) && existsSync(resolve(FACTORY, s(k.test))), 'golden 用例文件不存在');
  need('kernel.cases', 'E106', typeof k.cases === 'number' && k.cases >= 20, 'golden 用例数必须 ≥20');

  // 市场证据
  const ev = man.marketEvidence || {};
  need('marketEvidence.demandSignals', 'E103', Array.isArray(ev.demandSignals) && ev.demandSignals.length >= 2, '至少 2 条公开需求信号（含来源与数值）');
  need('marketEvidence.painPoints', 'E103', Array.isArray(ev.painPoints) && ev.painPoints.length >= 2, '至少 2 条竞品差评原话');
  need('marketEvidence.competitorGap', 'E103', s(ev.competitorGap).length >= 15, '必填，说清我们与在位者的差异');
  need('marketEvidence.priceBenchmark', 'E103', Array.isArray(ev.priceBenchmark) && ev.priceBenchmark.length >= 2, '至少 2 个竞品定价');
  if (Array.isArray(ev.demandSignals)) {
    ev.demandSignals.forEach((d, i) => {
      if (!s(d.source) || !s(d.signal)) errs.push(fail('E103', `demandSignals[${i}]：必须含 source 与 signal`));
    });
  }

  // 命名查重
  const nc = man.nameCheck || {};
  need('nameCheck.date', 'E104', /^\d{4}-\d{2}-\d{2}$/.test(s(nc.date)), '必须记录查重日期');
  need('nameCheck.exactHits', 'E104', typeof nc.exactHits === 'number' && nc.exactHits === 0, '存在精确同名，不可用');

  // 独有数据资产
  need('dataAsset', 'E110', Array.isArray(man.dataAsset) && man.dataAsset.length >= 1, '至少一份别人没有的、核对过的数据资产');

  // AI 生态四件套
  const ai = man.aiSurfaces || {};
  need('aiSurfaces.intents', 'E107', Array.isArray(ai.intents) && ai.intents.length >= 2, '至少 2 个可一句话完成的 App Intent');
  if (Array.isArray(ai.intents)) {
    ai.intents.forEach((it, i) => {
      if (!s(it.name) || !Array.isArray(it.parameters) || it.parameters.length < 1) {
        errs.push(fail('E107', `intents[${i}]：必须含 name 与至少 1 个 parameters（禁止只有 Open 的壳意图）`));
      }
    });
  }
  need('aiSurfaces.entities', 'E108', Array.isArray(ai.entities) && ai.entities.length >= 1, '至少 1 个 AppEntity（参数化前提）');
  need('aiSurfaces.spotlight', 'E109', ai.spotlight === true, '必须接 Spotlight 语义索引');
  need('aiSurfaces.foundationModels', 'E001', s(ai.foundationModels).length >= 10, '必填，说明本地模型的职责边界');
  need('aiSurfaces.surfaces', 'E001', Array.isArray(ai.surfaces) && ai.surfaces.length >= 2, '系统表面至少 2 项（Widget/控件/Live Activity/分享接收/快捷指令）');

  // 红线
  const rl = man.redLines || {};
  need('redLines.sameness', 'E001', s(rl.sameness).length >= 20, '必填，说清与已上架款为何不是同一条动作链');
  need('redLines.noAccount', 'E001', rl.noAccount === true, '必须无账号');
  need('redLines.noBackend', 'E001', rl.noBackend === true, '必须无后端');
  need('redLines.noSubscription', 'E001', rl.noSubscription === true, '必须无订阅');
  need('redLines.excludedTerritories', 'E111', Array.isArray(rl.excludedTerritories) && rl.excludedTerritories.includes('CHN'), '必须排除中国大陆（CHN）');

  // 硬件能力（E114）：可以不用，但必须显式评估过；用了就必须写清降级路径
  if (!Array.isArray(man.hardware)) {
    warns.push(fail('W114', 'hardware 未评估：新立项请显式写数组，不用就写 []（见 立项闸门-v2 第五节）'));
  } else {
    man.hardware.forEach((h, i) => {
      const name = s(h && h.name);
      if (!name) {
        errs.push(fail('E114', `hardware[${i}]：必须含 name（白名单：${HW_ALLOWED.join(' / ')}）`));
      } else if (!HW_ALLOWED.includes(name)) {
        errs.push(fail('E114', `hardware[${i}]：${name} 不在可用白名单（${HW_ALLOWED.join(' / ')}），做不到的能力不许写进立项`));
      }
      if (!s(h && h.fallback)) errs.push(fail('E114', `hardware[${i}]：必须写 fallback，说明无此硬件或权限被拒时功能剩什么`));
    });
  }

  const dupSlug = existsSync(join(PROJECTS, s(man.slug)));
  if (dupSlug) errs.push(fail('E113', `项目/${s(man.slug)} 已存在，禁止同 slug 重复生成`));

  return { errs, warns };
}

function appJson(man) {
  return {
    name: man.displayName,
    slug: man.slug,
    version: '1.0.0',
    orientation: 'portrait',
    scheme: man.slug,
    userInterfaceStyle: man.designSystem === 'ledger' ? 'light' : 'dark',
    newArchEnabled: true,
    icon: './assets/icon.png',
    ios: {
      supportsTablet: true,
      bundleIdentifier: man.bundleId,
      buildNumber: '1',
      infoPlist: { ITSAppUsesNonExemptEncryption: false },
    },
  };
}

function pkgJson(man) {
  return {
    name: man.slug,
    version: '1.0.0',
    main: 'index.js',
    private: true,
    scripts: { start: 'expo start', ios: 'expo start --ios', test: `node --test test/${basename(man.kernel.test)}` },
    dependencies: {
      '@react-native-async-storage/async-storage': '~2.2.0',
      expo: '~54.0.0',
      'expo-build-properties': '~1.0.10',
      'expo-status-bar': '~3.0.0',
      react: '19.1.0',
      'react-native': '0.81.5',
      'react-native-safe-area-context': '~5.6.0',
      // Local Expo modules MUST be declared as file: dependencies, otherwise
      // autolinking never sees expo-module.config.json and the Swift layer is
      // silently dropped from the build (JS then degrades to its fallback).
      'aios-shared': 'file:./modules/aios-shared',
      applemf: 'file:./modules/applemf',
    },
    devDependencies: { '@babel/core': '^7.25.0' },
  };
}

const APP_JS = `import React from 'react';
import { StatusBar } from 'expo-status-bar';
import manifest from './src/manifest.json';
import { AppShell } from './src/shell/AppShell';

export default function App() {
  return (
    <>
      <StatusBar style="light" />
      <AppShell manifest={manifest} />
    </>
  );
}
`;

const INDEX_JS = `import { registerRootComponent } from 'expo';
import App from './App';

registerRootComponent(App);
`;

function aiChecklist(man) {
  const ai = man.aiSurfaces;
  const lines = [
    `# ${man.displayName} · 提审前 AI 生态核对清单`,
    '',
    '> 由工厂按 manifest 生成，逐项打勾才能提审。缺任一项按“仓库有、包里没有”处理，直接驳回。',
    '',
    '## L1 意图层',
    ...ai.intents.map((it) => `- [ ] \`${it.name}\`（参数：${it.parameters.join(', ')}）— 一句话：${it.utterance || '待写'}`),
    '',
    '## L1.5 参数化',
    ...ai.entities.map((e) => `- [ ] \`${e}\` 进 AppEntity，字段可被 Siri 自然语言填参`),
    '',
    '## L2 语义索引',
    `- [${ai.spotlight ? ' ' : '!'}] Spotlight IndexedEntity（只索引元数据，不索引敏感正文）`,
    '',
    '## L3 本地模型',
    `- [ ] Foundation Models 职责边界：${ai.foundationModels}`,
    '- [ ] 模型只解释本机已算出的结果，不自由生成金额/日期/剂量',
    '',
    '## L4 系统表面',
    ...ai.surfaces.map((sf) => `- [ ] ${sf}`),
    '',
    '## 门禁（CI）',
    '- [ ] ipa 解包 `grep -raq "AppIntent"` 命中',
    '- [ ] ipa 解包 `grep -raq "AppleFMModule"` 命中（若启用本地模型）',
    '- [ ] `plutil` 读 `NSUserActivityTypes` 非空',
  ];
  return lines.join('\n') + '\n';
}

function brief(man) {
  const ev = man.marketEvidence;
  return [
    `# ${man.displayName} · 立项摘要（由 manifest 生成）`,
    '',
    `- 一句话用途：${man.jobToBeDone}`,
    `- 目标人群：${man.targetUser}`,
    `- 类别 / 定价：${man.category} / $${man.price.usd} 一次性买断`,
    `- Bundle：${man.bundleId}`,
    `- 设计系统：${man.designSystem}`,
    '',
    '## 市场证据',
    '',
    '| 来源 | 信号 |',
    '|---|---|',
    ...ev.demandSignals.map((d) => `| ${d.source} | ${d.signal} |`),
    '',
    '### 差评原话',
    ...ev.painPoints.map((p) => `- “${p.quote}” —— ${p.source}`),
    '',
    `### 与在位者的差异\n${ev.competitorGap}`,
    '',
    '### 竞品定价',
    ...ev.priceBenchmark.map((p) => `- ${p.app}：${p.price}（${p.note}）`),
    '',
    '## 独有数据资产',
    ...man.dataAsset.map((d) => `- ${d}`),
    '',
    '## 4.3 防撞',
    man.redLines.sameness,
  ].join('\n') + '\n';
}

function generate(man, outDir) {
  const code = outDir;
  const src = join(code, 'src'); // 内核直接落 src/，与现有工程 `src/calc.js` 习惯一致，用例按 ../src 引用
  const shellDir = join(code, 'src', 'shell');
  [code, src, shellDir, join(code, 'test'), join(code, 'docs'), join(code, 'assets')].forEach((d) =>
    mkdirSync(d, { recursive: true })
  );

  const kernelEntry = resolve(FACTORY, man.kernel.entry);
  const kernelTest = resolve(FACTORY, man.kernel.test);
  const kName = basename(kernelEntry);
  copyFileSync(kernelEntry, join(src, kName));
  copyFileSync(kernelTest, join(code, 'test', basename(kernelTest)));
  copyFileSync(join(FACTORY, 'packages', 'shell', 'AppShell.js'), join(shellDir, 'AppShell.js'));
  copyFileSync(join(FACTORY, 'packages', 'design', 'tokens.js'), join(shellDir, 'tokens.js'));

  writeFileSync(join(code, 'app.json'), JSON.stringify(appJson(man), null, 2), 'utf8');
  writeFileSync(join(code, 'package.json'), JSON.stringify(pkgJson(man), null, 2), 'utf8');
  writeFileSync(join(code, 'App.js'), APP_JS, 'utf8');
  writeFileSync(join(code, 'index.js'), INDEX_JS, 'utf8');
  writeFileSync(join(code, 'src', 'manifest.json'), JSON.stringify(man, null, 2), 'utf8');
  writeFileSync(join(code, 'docs', 'AI生态清单.md'), aiChecklist(man), 'utf8');
  writeFileSync(join(code, 'docs', '立项摘要.md'), brief(man), 'utf8');

  return { kernel: join(src, kName), test: join(code, 'test', basename(kernelTest)) };
}

function parseArgs(argv) {
  const o = { check: false, force: false, manifest: null, out: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--check') o.check = true;
    else if (a === '--force') o.force = true;
    else if (a === '--manifest') o.manifest = argv[++i];
    else if (a === '--out') o.out = argv[++i];
  }
  return o;
}

function main() {
  const o = parseArgs(process.argv.slice(2));
  if (!o.manifest) {
    console.error('缺少 --manifest <file>');
    process.exit(2);
  }
  const manPath = resolve(FACTORY, o.manifest);
  const man = JSON.parse(readFileSync(manPath, 'utf8'));
  // 显式指定 --out（例如迁到别处/试跑）时，不因同名项目已存在而拦截
  const { errs, warns } = validate(man);
  const blocking = errs.filter((e) => !(o.out && e.code === 'E113'));

  if (blocking.length) {
    console.log(`✗ ${man.displayName || man.slug} 未过闸门（${blocking.length} 项）`);
    blocking.forEach((e) => console.log(`  [${e.code}] ${e.msg}`));
    process.exit(1);
  }
  if (warns.length) warns.forEach((w) => console.log(`  ! [${w.code}] ${w.msg}`));

  console.log(`✓ 闸门通过：${man.displayName}（${man.slug}）`);
  if (o.check) return;

  const out = o.out ? resolve(FACTORY, o.out) : join(PROJECTS, man.slug, '代码');
  const made = generate(man, out);
  console.log(`  生成：${out}`);
  console.log(`  内核：${made.kernel}`);
  console.log(`  用例：${made.test}`);
  console.log('  下一步：npm i && node --test test/ && expo start');
}

main();
