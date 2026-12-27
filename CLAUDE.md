@AGENTS.md

## Claude Code

- [AGENTS.md](AGENTS.md) is the shared source. Put project guidance there, and only Claude-specific notes here.
- Playwright is for the test suite. Use a browser tool for looking at pages.
- Run long checks side by side (`vitest --shard=1/2` and `2/2`), but only one Playwright run at a time.
