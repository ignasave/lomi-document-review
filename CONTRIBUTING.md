# Contributing

## Commit rules

Keep each commit focused on one change that can be reviewed and reverted independently. Include the tests and documentation for that change in the same commit. Use `git add -p` to separate unrelated changes in one file.

Write the subject as `type(scope): description`. Use an imperative description, such as `fix(api): reject empty uploads` or `test(web): cover correction drafts`. The scope is optional. Choose a lowercase area such as `api`, `web`, `worker`, or `db`.

Use `feat` for features, `fix` for bug fixes, `refactor` for restructuring, and `perf` for performance changes. Use `docs`, `test`, `style`, `build`, `ci`, `chore`, or `revert` for the corresponding work. For a breaking change, append `!` before the colon or add a `BREAKING CHANGE:` footer explaining the impact. Git-generated merge, revert, and autosquash messages are accepted. [Conventional Commits specification](https://www.conventionalcommits.org/en/v1.0.0/)

## Local hooks

Run `pnpm format` to apply the workspace Prettier configuration. Run `pnpm format:check` to check formatting locally with the same settings as CI.

After installing the workspace dependencies, run `pnpm hooks:install` once per clone. This configures Git to use the versioned hooks in `.githooks/`.

The pre-commit hook checks staged changes for whitespace errors, checks formatting with Prettier, and runs ESLint on staged TypeScript and TSX files. Stage any fixes before committing. The commit-msg hook checks the subject. Run `pnpm typecheck` and the tests for the changed workspaces before sharing your commits.
