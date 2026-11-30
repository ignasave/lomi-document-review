import { execFileSync } from 'node:child_process';
import { ESLint } from 'eslint';
import * as prettier from 'prettier';

// With renames split into additions and deletions, each raw record has one path.
const changes = execFileSync(
  'git',
  [
    'diff',
    '--cached',
    '--raw',
    '--no-abbrev',
    '--no-renames',
    '--diff-filter=AMT',
    '-z',
  ],
  { encoding: 'utf8' },
).split('\0');

const eslint = new ESLint();
const lintResults = [];
const unformatted = [];
for (let i = 0; i + 1 < changes.length; i += 2) {
  const [, mode, , blob] = changes[i].split(' ');
  const path = changes[i + 1];
  if (!mode.startsWith('100')) continue; // Only regular files have source text to check.

  const lint = /\.tsx?$/.test(path);
  const { inferredParser } = await prettier.getFileInfo(path, {
    ignorePath: ['.gitignore', '.prettierignore'],
  });
  if (!lint && !inferredParser) continue;
  const staged = execFileSync('git', ['cat-file', 'blob', blob], {
    encoding: 'utf8',
    maxBuffer: Infinity,
  });

  if (inferredParser) {
    const options = await prettier.resolveConfig(path, { editorconfig: true });
    try {
      if (!(await prettier.check(staged, { ...options, filepath: path })))
        unformatted.push(path);
    } catch (error) {
      console.error(path, error.message);
      process.exitCode = 1;
    }
  }
  if (lint)
    lintResults.push(...(await eslint.lintText(staged, { filePath: path })));
}

if (unformatted.length) {
  console.error(
    'Run pnpm exec prettier --write on these files, then stage the corrections.',
  );
  console.error(unformatted.join('\n'));
  process.exitCode = 1;
}
if (lintResults.some((result) => result.errorCount || result.warningCount)) {
  const formatter = await eslint.loadFormatter('stylish');
  process.stderr.write(formatter.format(lintResults));
  process.exitCode = 1;
}
