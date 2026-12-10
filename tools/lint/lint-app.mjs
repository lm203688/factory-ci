// UI 引用检查：catch「用了没定义的变量 / 没 import 的组件」，补语法校验查不出的那类错。
// 用法：node lint-app.mjs <App.js 路径> [更多路径...]
// 退出码 0 = 干净；1 = 有 error。
import { ESLint } from "eslint";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const targets = process.argv.slice(2);
if (targets.length === 0) {
  console.log("usage: node lint-app.mjs <file...>");
  process.exit(2);
}

const eslint = new ESLint({
  cwd: here,
  useEslintrc: false,
  overrideConfigFile: path.join(here, ".eslintrc.json"),
  resolvePluginsRelativeTo: here,
  ignore: false,
  errorOnUnmatchedPattern: false,
});

const results = await eslint.lintFiles(targets.map((f) => path.resolve(f)));
let errors = 0;
for (const r of results) {
  const rows = [...r.messages].filter((m) => m.severity === 2);
  const name = path.basename(path.dirname(path.dirname(r.filePath))) + "/" + path.basename(r.filePath);
  if (rows.length === 0) {
    console.log(`CLEAN ${name}`);
  } else {
    errors += rows.length;
    for (const m of rows) console.log(`ERR   ${name}:${m.line}:${m.column} ${m.ruleId} ${m.message}`);
  }
}
process.exit(errors ? 1 : 0);
