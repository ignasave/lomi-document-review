import { execFileSync } from 'node:child_process'

const paths = execFileSync('git', ['diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z'], {
  encoding: 'utf8',
}).split('\0').filter((path) => /\.tsx?$/.test(path))

if (paths.length > 0) {
  const { ESLint } = await import('eslint')
  const eslint = new ESLint()
  const results = []
  for (const path of paths) {
    const staged = execFileSync('git', ['cat-file', 'blob', ':' + path], { encoding: 'utf8' })
    results.push(...await eslint.lintText(staged, { filePath: path }))
  }
  if (results.some((result) => result.errorCount || result.warningCount)) {
    const formatter = await eslint.loadFormatter('stylish')
    process.stderr.write(formatter.format(results))
    process.exitCode = 1
  }
}
