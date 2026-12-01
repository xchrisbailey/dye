# dye

Switches the colour theme of every terminal and terminal app on this machine in one step: ghostty, Rex, nvim, bat, fzf, vivid (`LS_COLORS`), eza, btop, gh-dash, bottom, delta, opencode, Claude Code, Codex, omp, herdr and atuin. See [`GLOSSARY.md`](GLOSSARY.md) for the vocabulary and [`docs/adr/`](docs/adr) for why it works through nix.

## Usage

```sh
dye                      # pick a Theme with a live preview, then Apply it
dye list                 # list Themes (* marks the current one)
dye current              # show the current Theme
dye apply <theme> [-y]   # switch every Target to <theme>; -y skips the Install prompt
dye check                # check every Target is set up for dye
dye completions zsh      # print the zsh completion script
```

For tab completion, source the script from `.zshrc` after `compinit`:

```zsh
_zcache dye-completions.zsh dye completions zsh && source $REPLY
```

An Apply:
1. checks every Target is set up
2. lists the Ports it needs to Install and asks once
3. writes the dye-owned files in the dotfiles and `git add`s them, without committing
4. runs `sudo darwin-rebuild switch`
5. reloads ghostty, every running nvim and Rex
6. writes the apps that own their config in place (opencode, Claude Code, Codex, omp, herdr, atuin; see [ADR 0002](docs/adr/0002-app-owned-configs-in-place.md)), reloading herdr. Codex sessions need a restart.

If anything fails before the rebuild finishes, every file it touched is restored.

dye edits the dotfiles repo at `~/dotfiles`, or `$DYE_DOTFILES` if set.

### One-time setup

- **Rex:** turn on Remote Control in Rex settings. Without it, Rex refuses theme changes.
- **ghostty:** the first Apply triggers a macOS prompt asking to let your terminal control Ghostty, which is needed for `reload_config`.

## Adding a Theme

Add `themes/<id>.toml` with a Port for every Target, and import it in `themes/index.ts`. A file Port is one of:

- `url` + `sha256`: fetched on Install. The URL must be pinned to a commit.
- `bundled = "<target>/<file>"`: a file in `themes/ports/`, for when no upstream port exists. Import it in `themes/index.ts` too.

Claude Code, herdr, atuin, gh-dash, bottom (and omp, for Themes it has no builtin for) get **Derived Ports**: dye generates their theme from the Theme's ghostty Palette, so a new Theme covers them without any extra files. Codex reuses the bat Port's `.tmTheme` unless the Theme names a Codex builtin, and delta follows bat through `BAT_THEME`.

The Kanagawa vivid themes are bundled. They're vivid's tokyonight-night theme re-coloured from the kanagawa.nvim palette.

## Development

```sh
bun install
bun run dev -- list       # run from source
bun test
bun run typecheck
bun run build             # dist/dye
bun run install:local     # ~/.local/bin/dye
```

OpenTUI is pinned to an exact version because it's pre-1.0 and its API changes between releases.
