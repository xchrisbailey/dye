# Targets whose app rewrites its own config are written in place, after the rebuild

opencode, Claude Code, Codex, omp, herdr and atuin each save their own config file (`/theme` pickers, `atuin config set`), so those files can't be read-only nix-store symlinks the way ADR 0001 would have them. dye writes these Targets in place, in the live file under `~`, after `darwin-rebuild switch` succeeds. A failure there is a warning rather than a rollback, because the rebuild has already switched everything else. Where the live file is a writable link into the dotfiles (opencode, herdr, omp, atuin), the edit lands in the repo and is staged like any other.

## Consequences

- The current Theme for these Targets is reproducible from the dotfiles only for the linked files; `~/.codex/config.toml` and `~/.claude/settings.json` stay untracked because they churn (project trust entries, auto-mode notes). `dye apply <current>` restores them.
- Their theme files (Claude and omp theme JSON, Codex `.tmTheme`, atuin theme TOML) live next to the app's config, not in the store, so the apps' own theme editors can write there too.

## Considered Options

- **Writable links for every app config**: tracked in git, but Codex and Claude rewrite their files constantly with machine-specific state.
- **nix-managed configs**: the apps fail with `EACCES` when saving settings.
