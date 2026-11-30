import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import type { Theme } from "./catalog.ts"
import { isMissing, PATHS } from "./dotfiles.ts"
import { btopName, listedPlugins, nixString, portName, renderGhostty, renderLua, renderZsh } from "./render.ts"
import { BAT_THEME, BTOP_THEME, checkSetup } from "./setup.ts"
import { GHOSTTY_BIN, type System } from "./system.ts"

export type ApplyDeps = {
  dotfiles: string
  catalog: Theme[]
  system: System
  log: (line: string) => void
}

/** One file an Apply writes, relative to the dotfiles repo. */
type Edit = { path: string; content: string | Uint8Array }

export class ApplyError extends Error {}

/**
 * Switches every Target to `theme`: writes the dye-owned files in the dotfiles,
 * stages them, and rebuilds. Any failure before the rebuild succeeds puts every
 * touched file back the way it was.
 */
export async function apply(theme: Theme, deps: ApplyDeps): Promise<void> {
  const { dotfiles, system, log } = deps

  const problems = await checkSetup(dotfiles, system)
  if (problems.length > 0) {
    throw new ApplyError(`not set up for dye (run dye check):\n${problems.map((p) => `  ${p.target}: ${p.message}`).join("\n")}`)
  }

  const edits = await planEdits(theme, deps)
  const changed: Edit[] = []
  const before = new Map<string, Uint8Array | undefined>()
  for (const edit of edits) {
    const previous = await readBytes(join(dotfiles, edit.path))
    if (previous && equalBytes(previous, toBytes(edit.content))) continue
    before.set(edit.path, previous)
    changed.push(edit)
  }
  if (changed.length === 0) {
    log(`already on ${theme.name}`)
    return
  }

  const rollback = async () => {
    for (const [path, content] of before) {
      if (content) await writeFile(join(dotfiles, path), content)
      else await rm(join(dotfiles, path), { force: true })
    }
    // unstaging is best effort: the file contents are what matter, and a git
    // failure here must not hide the error that caused the rollback
    const res = await system.exec("git", ["-C", dotfiles, "reset", "-q", "--", ...before.keys()])
    if (res.code !== 0) log(`warning: could not unstage: ${res.stderr.trim()}`)
  }

  try {
    for (const edit of changed) {
      await mkdir(dirname(join(dotfiles, edit.path)), { recursive: true })
      await writeFile(join(dotfiles, edit.path), edit.content)
      log(`wrote ${edit.path}`)
    }
    // flakes only see files git knows about, so new Ports must be staged
    await git(system, dotfiles, ["add", "--", ...changed.map((e) => e.path)])

    await validateGhostty(dotfiles, system)

    log("rebuilding: sudo darwin-rebuild switch")
    const code = await system.interactive("sudo", ["darwin-rebuild", "switch", "--flake", dotfiles])
    if (code !== 0) throw new ApplyError(`darwin-rebuild failed (exit ${code})`)
  } catch (error) {
    await rollback()
    log("restored the dotfiles to how they were before this Apply")
    throw error
  }
}

async function planEdits(theme: Theme, { dotfiles, catalog }: ApplyDeps): Promise<Edit[]> {
  const read = (rel: string) => readFile(join(dotfiles, rel), "utf8")
  const { ports } = theme

  for (const [target, port, dir] of [
    ["ghostty", ports.ghostty, PATHS.ghosttyThemes],
    ["bat", ports.bat, PATHS.batThemes],
    ["eza", ports.eza, PATHS.ezaThemes],
    ["btop", ports.btop, PATHS.btopThemes],
  ] as const) {
    if (port.kind === "file" && !(await readBytes(join(dotfiles, dir, port.fileName)))) {
      throw new ApplyError(`${theme.name} needs its ${target} Port Installed (${port.fileName})`)
    }
  }

  const eza = ports.eza
  const ezaTheme = await readFile(join(dotfiles, PATHS.ezaThemes, eza.fileName))

  return [
    { path: PATHS.ghosttyDye, content: renderGhostty(theme) },
    { path: PATHS.nvimDye, content: renderLua(theme, catalog, listedPlugins(await read(PATHS.nvimDye))) },
    { path: PATHS.dyeZsh, content: renderZsh(theme) },
    { path: PATHS.ezaTheme, content: ezaTheme },
    { path: PATHS.batNix, content: (await read(PATHS.batNix)).replace(BAT_THEME, (_, lead) => `${lead}${nixString(portName(ports.bat))};`) },
    { path: PATHS.btopConf, content: (await read(PATHS.btopConf)).replace(BTOP_THEME, (_, lead) => `${lead}"${btopName(theme)}"`) },
    { path: PATHS.current, content: `${theme.id}\n` },
  ]
}

/**
 * Ghostty only reports an unknown theme when it loads the config, so check
 * dye.conf before rebuilding. A scratch HOME points ghostty's theme search at
 * the dotfiles copy of the themes, which the live ~/.config doesn't have yet.
 */
async function validateGhostty(dotfiles: string, system: System) {
  const home = await mkdtemp(join(tmpdir(), "dye-ghostty-"))
  try {
    await mkdir(join(home, ".config/ghostty"), { recursive: true })
    await symlink(join(dotfiles, PATHS.ghosttyThemes), join(home, ".config/ghostty/themes"))
    const res = await system.exec(GHOSTTY_BIN, ["+validate-config", `--config-file=${join(dotfiles, PATHS.ghosttyDye)}`], { env: { HOME: home } })
    if (res.code !== 0) throw new ApplyError(`ghostty rejected dye.conf: ${res.stdout}${res.stderr}`.trim())
  } finally {
    await rm(home, { recursive: true, force: true })
  }
}

async function git(system: System, dotfiles: string, args: string[]) {
  const res = await system.exec("git", ["-C", dotfiles, ...args])
  if (res.code !== 0) throw new ApplyError(`git ${args[0]} failed: ${res.stderr.trim()}`)
}

async function readBytes(path: string): Promise<Uint8Array | undefined> {
  try {
    return new Uint8Array(await readFile(path))
  } catch (error) {
    if (isMissing(error)) return undefined
    throw error
  }
}

function toBytes(content: string | Uint8Array): Uint8Array {
  return typeof content === "string" ? new TextEncoder().encode(content) : content
}

function equalBytes(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((byte, i) => byte === b[i])
}
