# dye

dye switches the colour theme of every terminal and terminal app on one machine in a single step.

## Language

**Theme**:
A specific named look, such as Catppuccin Mocha, made up of one **Port** for every **Target**.
_Avoid_: Colorscheme, palette, flavour

**Appearance**:
Whether a **Theme** is light or dark.
_Avoid_: Mode, background

**Family**:
A group of **Themes** from the same source, such as Catppuccin (Mocha, Latte, …) or Tokyonight.
_Avoid_: Flavour, variant, scheme

**Target**:
An app whose colours dye controls, such as Ghostty or Neovim.
_Avoid_: Integration, plugin, adapter, app

**Port**:
A **Theme**'s version for one **Target**, such as the kanagawa.nvim plugin or a Catppuccin btop theme file.
_Avoid_: Asset, adapter, theme file

**Install**:
Adding a missing **Port** to the dotfiles so its **Target** can use it.
_Avoid_: Provision, fetch, setup

**Apply**:
Switching every **Target** to one **Theme**, including the ones already running where possible.
_Avoid_: Set, sync, switch
