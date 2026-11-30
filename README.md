# dye

Switches the colour theme of every terminal and terminal app on this machine in one step: ghostty, Rex, nvim, bat, fzf, vivid (`LS_COLORS`), eza and btop. See [`GLOSSARY.md`](GLOSSARY.md) for the vocabulary and [`docs/adr/`](docs/adr) for why it works through nix.

## Usage

```sh
dye                      # pick a Theme with a live preview, then Apply it
dye list                 # list Themes (* marks the current one)
dye current              # show the current Theme
dye apply <theme> [-y]   # switch every Target to <theme>; -y skips the Install prompt
dye check                # check every Target is set up for dye
```

An Apply:
1. checks every Target is set up
2. lists the Ports it needs to Install and asks once
3. writes the dye-owned files in the dotfiles and `git add`s them, without committing
4. runs `sudo darwin-rebuild switch`
5. reloads ghostty, every running nvim and Rex

If anything fails before the rebuild finishes, every file it touched is restored.

dye edits the dotfiles repo at `~/dotfiles`, or `$DYE_DOTFILES` if set.

### One-time setup

- **Rex:** turn on Remote Control in Rex settings. Without it, Rex refuses theme changes.
- **ghostty:** the first Apply triggers a macOS prompt asking to let your terminal control Ghostty, which is needed for `reload_config`.

## Adding a Theme

Add `themes/<id>.toml` with a Port for every Target, and import it in `themes/index.ts`. The Catppuccin files show each Port kind. A fetched file must use a URL pinned to a commit, plus its `sha256`.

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
