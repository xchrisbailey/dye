import { readdir } from "node:fs/promises"
import { userInfo } from "node:os"
import { join } from "node:path"
import type { Theme } from "./catalog.ts"
import { findRexApp, findRexTheme, firstLine, ghosttyThemeFile, listRexThemes, rexDo } from "./rex.ts"
import type { System } from "./system.ts"

export type ReloadDeps = {
  dotfiles: string
  system: System
  log: (line: string) => void
  /** Rex doesn't have this Theme yet, so import it rather than switch to it */
  rexImport: boolean
  /** where nvim puts its server sockets; defaults to $TMPDIR/nvim.$USER */
  nvimSocketDir?: string
}

/**
 * Brings running apps onto the Theme the rebuild just made current. The rebuild
 * already succeeded, so a failed reload is a warning: the app catches up on its
 * next start. Shells need nothing here; dye.zsh's precmd hook re-sources itself.
 */
export async function reload(theme: Theme, deps: ReloadDeps): Promise<string[]> {
  const warnings: string[] = []
  const warn = (msg: string) => {
    warnings.push(msg)
    deps.log(`warning: ${msg}`)
  }
  await reloadGhostty(deps, warn)
  await reloadNvim(theme, deps, warn)
  await reloadRex(theme, deps, warn)
  return warnings
}

// `application "Ghostty" is running` checks without launching it
const GHOSTTY_SCRIPT = `
if application "Ghostty" is running then
  tell application "Ghostty"
    if (count of terminals) > 0 then
      perform action "reload_config" on terminal 1
      return "reloaded"
    end if
  end tell
end if
return "not running"`

async function reloadGhostty({ system, log }: ReloadDeps, warn: (msg: string) => void) {
  const res = await system.exec("osascript", ["-e", GHOSTTY_SCRIPT], { timeoutMs: 10_000 })
  if (res.code !== 0) {
    const hint = /not allowed|-1743/.test(res.stderr) ? " (allow this terminal to control Ghostty in System Settings › Privacy & Security › Automation)" : ""
    warn(`ghostty did not reload: ${firstLine(res.stderr)}${hint}`)
  } else if (res.stdout.trim() === "reloaded") {
    log("reloaded ghostty")
  }
}

async function reloadNvim(theme: Theme, deps: ReloadDeps, warn: (msg: string) => void) {
  const { system, log } = deps
  const dir = deps.nvimSocketDir ?? join(process.env.TMPDIR ?? "/tmp", `nvim.${userInfo().username}`)
  const colorscheme = theme.ports.nvim.colorscheme
  let reloaded = 0
  for (const socket of await nvimSockets(dir)) {
    const res = await system.exec("nvim", ["--server", socket, "--remote-expr", `execute('set background=${theme.appearance} | colorscheme ${colorscheme}')`], { timeoutMs: 5_000 })
    // a socket left behind by an nvim that exited refuses the connection; skip it quietly
    if (/connection refused|no such file/i.test(res.stderr)) continue
    if (res.code !== 0 || /E185/.test(res.stdout + res.stderr)) {
      warn(`nvim at ${socket} could not load ${colorscheme}; restart it to pick up the new plugin`)
    } else {
      reloaded++
    }
  }
  if (reloaded > 0) log(`reloaded ${reloaded} nvim instance${reloaded === 1 ? "" : "s"}`)
}

/** nvim's default server sockets live at <dir>/<random>/nvim.<pid>.0 */
async function nvimSockets(dir: string): Promise<string[]> {
  let entries
  try {
    entries = await readdir(dir, { recursive: true, withFileTypes: true })
  } catch {
    return []
  }
  return entries.filter((e) => e.isSocket() && e.name.startsWith("nvim.")).map((e) => join(e.parentPath, e.name))
}

async function reloadRex(theme: Theme, deps: ReloadDeps, warn: (msg: string) => void) {
  const { system, log } = deps
  const app = await findRexApp(system)
  if ("error" in app) {
    if (app.error !== "Rex.app is not running") warn(`rex: ${app.error}`)
    return
  }

  if (deps.rexImport) {
    // importing also selects the theme, so no separate change is needed
    const path = ghosttyThemeFile(theme, deps.dotfiles)
    const res = await rexDo(system, app.id, "client.theme.import", { path })
    if (res.code !== 0) return warn(`rex could not import ${path}: ${firstLine(res.stderr)}`)
    return log(`imported ${theme.name} into Rex`)
  }

  const found = findRexTheme(await listRexThemes(system), theme)
  // an id avoids Rex's fuzzy match picking a different theme with a similar name
  const res = await rexDo(system, app.id, "client.theme.change", { name: found?.id ?? theme.ports.rex.name })
  if (res.code !== 0) return warn(`rex did not switch theme: ${firstLine(res.stderr)}`)
  log("switched Rex")
}
