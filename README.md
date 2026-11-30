# dye

Switches the colour theme of every terminal and terminal app on this machine in one step. See [`GLOSSARY.md`](GLOSSARY.md) for the vocabulary and [issue #1](https://github.com/xchrisbailey/dye/issues/1) for the v1 spec.

## Usage

```sh
dye                  # open the theme picker
dye list             # list Themes
dye current          # show the current Theme
dye apply <theme>    # switch every Target to <theme>
```

dye edits the dotfiles repo at `~/dotfiles`, or `$DYE_DOTFILES` if set.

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
