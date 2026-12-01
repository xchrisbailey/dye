import { readFile } from "node:fs/promises"
import { homedir } from "node:os"
import { isAbsolute, join, resolve } from "node:path"

/** Paths dye reads or writes, relative to the dotfiles repo. */
export const PATHS = {
  current: "home/.config/dye/theme",
  dyeZsh: "home/.config/dye/dye.zsh",
  ghosttyConfig: "home/.config/ghostty/config",
  ghosttyDye: "home/.config/ghostty/dye.conf",
  ghosttyThemes: "home/.config/ghostty/themes",
  nvimDye: "home/.config/nvim/lua/plugins/dye.lua",
  batNix: "modules/home/programs.nix",
  batThemes: "home/.config/bat/themes",
  ezaTheme: "home/Library/Application Support/eza/theme.yml",
  ezaThemes: "home/Library/Application Support/eza/themes",
  btopConf: "home/.config/btop/btop.conf",
  btopThemes: "home/.config/btop/themes",
  vividThemes: "home/.config/vivid/themes",
  ghDash: "home/.config/gh-dash/config.yml",
  bottom: "home/.config/bottom/bottom.toml",
} as const

export function resolveDotfiles(env: Record<string, string | undefined>): string {
  const override = env.DYE_DOTFILES?.trim()
  if (!override) return join(homedir(), "dotfiles")
  // the shell won't expand ~ inside a quoted assignment like DYE_DOTFILES="~/x"
  if (override === "~" || override.startsWith("~/")) return join(homedir(), override.slice(1))
  return isAbsolute(override) ? override : resolve(override)
}

/** The id of the current Theme, or undefined if none has been Applied. */
export async function readCurrent(dotfiles: string): Promise<string | undefined> {
  try {
    return (await readFile(join(dotfiles, PATHS.current), "utf8")).trim() || undefined
  } catch (error) {
    if (isMissing(error)) return undefined
    throw error
  }
}

export function isMissing(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT"
}
