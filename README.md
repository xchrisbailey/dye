# dye

Switch the colour theme of every terminal and terminal app on a Mac in one step.

```sh
dye apply kanagawa-wave
```

That command changes ghostty, Neovim, bat, fzf, `ls`, eza, btop, gh-dash, bottom, git diffs, Rex, opencode, Claude Code, Codex, omp, herdr and atuin. Running ghostty windows, Neovim instances, Rex and herdr switch immediately, and open shells pick it up at their next prompt.

dye is a personal tool built around a [nix-darwin](https://github.com/nix-darwin/nix-darwin) + home-manager dotfiles repo. It writes the theme into the dotfiles and rebuilds, so the current theme lives in git like everything else ([ADR 0001](docs/adr/0001-apply-through-nix.md)).

## Themes

| Family | Themes |
|---|---|
| Catppuccin | `catppuccin-mocha`, `catppuccin-latte` |
| Kanagawa | `kanagawa-wave`, `kanagawa-dragon`, `kanagawa-lotus` |
| Rosé Pine | `rose-pine`, `rose-pine-moon`, `rose-pine-dawn` |
| Tokyonight | `tokyonight-night`, `tokyonight-storm`, `tokyonight-moon`, `tokyonight-day` |

## Usage

```sh
dye                      # open the picker: browse Themes with a live preview, enter to Apply
dye list                 # list Themes, * marks the current one
dye current              # show the current Theme
dye apply <theme> [-y]   # switch everything to <theme>; -y skips the Install prompt
dye check                # check every app is set up for dye
dye completions zsh      # print the zsh completion script
```

The first time you Apply a Theme from a new Family, dye lists what it needs to Install (an nvim plugin, theme files for bat, eza, btop and so on) and asks once. Installed files stay, so switching back is instant.

### Tab completion

Source the completion script from `.zshrc`, after `compinit`:

```zsh
source <(dye completions zsh)
```

Theme names are looked up when you press Tab, so new Themes complete without regenerating anything.

## What it themes

| App | How | Live? |
|---|---|---|
| ghostty | `dye.conf` included from the ghostty config | yes, via AppleScript `reload_config` |
| Neovim | `lua/plugins/dye.lua`, a lazy.nvim spec for every installed theme plugin | yes, every running instance over its socket |
| fzf, `LS_COLORS` (vivid), bat, delta | `dye.zsh`, sourced from `.zshrc` | next prompt |
| bat | `programs.bat` theme in the nix config | next run |
| eza, btop, gh-dash, bottom | theme files and colour blocks in the dotfiles | next run |
| Rex | Rex's CLI (`client.theme.change`) | yes |
| opencode, Claude Code, Codex, omp, herdr, atuin | edited in place in each app's own config ([ADR 0002](docs/adr/0002-app-owned-configs-in-place.md)) | yes, except Codex and omp, which need a restart |

Where an app has no port for a Theme (Claude Code, herdr, atuin, gh-dash, bottom, and omp for some Themes), dye generates one from the Theme's ghostty colours. These **Derived Ports** follow the Theme's palette but won't match a hand-made theme exactly.

## How an Apply works

1. **Check:** every app is wired up for dye (`dye check`). If anything isn't, nothing is touched.
2. **Install:** missing theme files are downloaded from commit-pinned URLs and checked against their sha256, and missing nvim plugins are added. You confirm once.
3. **Write:** dye rewrites the files it owns in the dotfiles and `git add`s them. It doesn't commit; that's left to you.
4. **Rebuild:** `sudo darwin-rebuild switch --flake <dotfiles>`. If ghostty rejects the new config or the rebuild fails, every file dye touched is restored and any newly Installed files are removed.
5. **Reload:** ghostty, every running Neovim, and Rex switch live.
6. **Apps:** opencode, Claude Code, Codex, omp, herdr and atuin have their theme setting edited in place. Failures here are warnings, because the rebuild already succeeded.

## Requirements

- macOS, with a nix-darwin + home-manager flake at `~/dotfiles` (or `$DYE_DOTFILES`)
- [Bun](https://bun.sh) to build
- Apps are optional: dye skips one whose config directory doesn't exist

### Wiring up the dotfiles

dye writes only to files it owns, so each app's config points at a dye file once:

| File in the dotfiles | Needs |
|---|---|
| `home/.config/ghostty/config` | `config-file = ~/.config/ghostty/dye.conf` |
| `home/.config/ghostty/dye.conf`, `home/.config/nvim/lua/plugins/dye.lua`, `home/.config/dye/dye.zsh` | exist, starting with a `Managed by dye` comment |
| `home/.zshrc` | sources `~/.config/dye/dye.zsh`, and re-sources it on prompt when it changes |
| `modules/home/programs.nix` | one `theme = "…";` under `programs.bat` |
| `home/.config/btop/btop.conf` | one `color_theme = "…"` line |
| `home/.config/gh-dash/config.yml`, `home/.config/bottom/bottom.toml` | a `theme:` block and a `[colors]` table |

`dye check` reports anything missing, and also warns when an app has replaced one of its writable links into the dotfiles with a plain file.

One-time app setup:

- **Rex:** turn on Remote Control in Rex's settings.
- **ghostty:** allow your terminal to control Ghostty when macOS asks, on the first Apply.

## Install

```sh
git clone git@github.com:xchrisbailey/dye.git && cd dye
bun install
bun run install:local    # builds a standalone binary into ~/.local/bin/dye
```

## Adding a Theme

Add `themes/<id>.toml` and import it in `themes/index.ts`. A Theme needs a Port for every app; the apps that take Derived Ports need nothing.

```toml
name = "Tokyonight Storm"
family = "Tokyonight"
appearance = "dark"

[ghostty]
builtin = "TokyoNight Storm"

[rex]
name = "tokyonight-storm"

[nvim]
plugin = "folke/tokyonight.nvim"
colorscheme = "tokyonight-storm"

[bat]
url = "https://raw.githubusercontent.com/folke/tokyonight.nvim/<commit>/extras/sublime/tokyonight_storm.tmTheme"
sha256 = "…"
name = "tokyonight_storm"          # the file name without .tmTheme

[fzf]
colors = ["bg+:#2e3c64", "bg:#1f2335", "…"]

[vivid]
builtin = "tokyonight-storm"

[eza]
url = "https://raw.githubusercontent.com/folke/tokyonight.nvim/<commit>/extras/eza/tokyonight_storm.yml"
sha256 = "…"

[btop]
url = "…"
sha256 = "…"

[opencode]
builtin = "tokyonight"             # dark or light mode comes from appearance

[omp]                              # optional: Derived when omitted
builtin = "dark-tokyo-night"

# [codex] is optional too: it reuses the bat file unless a builtin is named
```

A Port is one of:

- `builtin = "<name>"`: the app already ships it
- `url` + `sha256`: downloaded on Install. The URL must be pinned to a full commit sha
- `bundled = "<app>/<file>"`: a file in `themes/ports/`, for when no upstream port exists (also imported in `themes/index.ts`). The Kanagawa vivid themes are bundled this way.

`bun test` loads the whole catalog and fails on a missing Port, an unpinned URL, or two Themes installing different files under the same name.

## Development

```sh
bun run dev -- list      # run from source
bun test                 # integration tests against a temporary dotfiles repo, with the rebuild and apps stubbed
bun run typecheck
bun run build            # dist/dye
```

Built with TypeScript on Bun and [OpenTUI](https://github.com/anomalyco/opentui) (Solid). OpenTUI is pinned to an exact version because it's pre-1.0 and its API changes between releases.

`GLOSSARY.md` defines the terms used in the code and docs (Theme, Target, Port, Install, Apply, Palette, Derived Port), and `docs/adr/` records why dye works the way it does.
