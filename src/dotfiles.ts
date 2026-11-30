import { homedir } from "node:os"
import { isAbsolute, join, resolve } from "node:path"

export function resolveDotfiles(env: Record<string, string | undefined>): string {
  const override = env.DYE_DOTFILES?.trim()
  if (!override) return join(homedir(), "dotfiles")
  // the shell won't expand ~ inside a quoted assignment like DYE_DOTFILES="~/x"
  if (override === "~" || override.startsWith("~/")) return join(homedir(), override.slice(1))
  return isAbsolute(override) ? override : resolve(override)
}
