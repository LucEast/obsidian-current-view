# Contributing

Thank you for helping to improve Current View!

## Report a bug or suggest a feature

- [Report a bug](https://github.com/LucEast/obsidian-current-view/issues/new?template=bug-report.yaml). Please include your Obsidian version, the plugin version, and the rules or frontmatter involved. The command "Current View: Explain current view mode" shows which rule applies.
- [Request a feature](https://github.com/LucEast/obsidian-current-view/issues/new).
- For questions, [start a discussion](https://github.com/LucEast/obsidian-current-view/discussions).

## Open a pull request

1. Fork the repository and create a branch from `main`.
2. Install the dependencies with `npm install`.
3. Make your change. Add or update tests in `__tests__/` if the behavior changes.
4. Run the same checks as the CI:

   ```bash
   npm run lint
   npm run test
   npm run build
   ```

5. Open a pull request against `main`. Describe what changes for users and how you tested it.

Small pull requests with one topic are easier to review. For larger changes, please open an issue first.

## Commit messages

Releases are created automatically from [conventional commits](https://www.conventionalcommits.org):

| Type | Use it for | Release |
|------|------------|---------|
| `feat:` | New features | Minor |
| `fix:`, `perf:`, `refactor:` | Fixes and changes to the plugin code | Patch |
| `docs:`, `test:`, `chore:`, `ci:` | Everything else | None |

Please do not change version numbers or `CHANGELOG.md` yourself.

## More information

- [DEVELOPER.md](DEVELOPER.md): local setup, tests, and releases
- [CLAUDE.md](CLAUDE.md): architecture overview
