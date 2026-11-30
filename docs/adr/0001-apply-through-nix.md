# Apply goes through nix, not a mutable state directory

Most Target configs on this machine are read-only nix-store symlinks managed by home-manager from `~/dotfiles`. An Apply edits the nix/dotfiles source and rebuilds, rather than writing to a dye-owned mutable directory that the configs include. A rebuild is much slower than an instant file write, but this keeps the current Theme declared in nix and reproducible on a fresh machine, and dye is a personal tool for a nix-managed setup.

## Consequences

- Rex is the exception: its theme lives in macOS defaults (an opaque blob Rex rewrites from memory), so dye Applies to Rex through its CLI (`rex do client.theme.change`) outside nix.
- Flakes ignore untracked files, so dye `git add`s every file it writes (without committing).

## Considered Options

- **Mutable state directory** (e.g. `~/.local/state/dye/`, included optionally by each Target's config): instant Apply, no rebuild, but the current Theme would live outside nix.
