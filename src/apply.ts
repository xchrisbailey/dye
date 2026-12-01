import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import type { FilePort, TargetId, Theme } from "./catalog.ts"
import { isMissing, PATHS } from "./dotfiles.ts"
import { batName, btopName, listedPlugins, nixString, renderGhostty, renderLua, renderZsh } from "./render.ts"
import { findRexTheme, ghosttyThemeFile, listRexThemes } from "./rex.ts"
import { BAT_THEME, BTOP_THEME, checkSetup, MARKER } from "./setup.ts"
import { bottomColors, ghDashColors } from "./derived.ts"
import { replaceTomlTables, setYamlPath } from "./edit.ts"
import { deriveColors, loadPalette, parseGhosttyTheme, type Palette } from "./palette.ts"
import { GHOSTTY_BIN, type System } from "./system.ts"

export type ApplyDeps = {
  dotfiles: string
  catalog: Theme[]
  system: System
  log: (line: string) => void
  /** Asked once, before anything is written, when Ports need Installing. */
  confirm: (installs: Install[]) => Promise<boolean>
}

/** A Port the Apply adds because the Target doesn't have it yet. */
export type Install = { target: TargetId; description: string }

export type ApplyResult = {
  /** false when the Theme was already Applied and nothing changed */
  changed: boolean
  /** Rex lacks this Theme and imports it after the rebuild */
  rexImport: boolean
}

/** One file an Apply writes, relative to the dotfiles repo. */
type Edit = { path: string; content: string | Uint8Array }

type FileInstall = Install & { port: FilePort; path: string }

export class ApplyError extends Error {}

/**
 * Switches every Target to `theme`: Installs missing Ports, writes the dye-owned
 * files in the dotfiles, stages them, and rebuilds. Any failure before the
 * rebuild succeeds puts every touched file back the way it was, which also
 * removes the Ports this Apply Installed.
 */
export async function apply(theme: Theme, deps: ApplyDeps): Promise<ApplyResult> {
  const { dotfiles, system, log } = deps

  const problems = await checkSetup(dotfiles, system)
  if (problems.length > 0) {
    throw new ApplyError(`not set up for dye (run dye check):\n${problems.map((p) => `  ${p.target}: ${p.message}`).join("\n")}`)
  }

  const fileInstalls = await missingFiles(theme, dotfiles)
  const listed = listedPlugins(await readFile(join(dotfiles, PATHS.nvimDye), "utf8"))
  const rexImport = !findRexTheme(await listRexThemes(system), theme)
  const installs: Install[] = [
    ...fileInstalls,
    ...(listed.includes(theme.ports.nvim.repo)
      ? []
      : [{ target: "nvim" as const, description: `nvim plugin ${theme.ports.nvim.repo} (lazy.nvim clones it on next start)` }]),
    ...(rexImport ? [{ target: "rex" as const, description: `Rex theme imported from ${ghosttyThemeFile(theme, dotfiles)}` }] : []),
  ]
  if (installs.length > 0 && !(await deps.confirm(installs))) throw new ApplyError("cancelled; nothing was changed")

  const fetched: Edit[] = []
  for (const install of fileInstalls) {
    fetched.push({ path: install.path, content: await portContent(install.port, system) })
    if (install.port.source.kind === "url") log(`fetched ${install.port.source.url}`)
  }

  const edits = [...fetched, ...(await renderEdits(theme, deps, listed, fetched))]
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
    return { changed: false, rexImport }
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
  return { changed: true, rexImport }
}

async function missingFiles(theme: Theme, dotfiles: string): Promise<FileInstall[]> {
  const { ports } = theme
  const candidates = [
    ["ghostty", ports.ghostty, PATHS.ghosttyThemes],
    ["bat", ports.bat, PATHS.batThemes],
    ["eza", ports.eza, PATHS.ezaThemes],
    ["btop", ports.btop, PATHS.btopThemes],
    ["vivid", ports.vivid, PATHS.vividThemes],
  ] as const
  const missing: FileInstall[] = []
  for (const [target, port, dir] of candidates) {
    if (port.kind !== "file") continue
    const path = `${dir}/${port.fileName}`
    if (await readBytes(join(dotfiles, path))) continue
    missing.push({ target, port, path, description: `${target} theme ${path}` })
  }
  return missing
}

// The hash pins the exact bytes nix will build, so a changed or tampered upstream file is refused.
async function portContent(port: FilePort, system: System): Promise<string | Uint8Array> {
  const source = port.source
  if (source.kind === "bundled") return source.content
  let body: Uint8Array
  try {
    body = await system.fetch(source.url)
  } catch (error) {
    throw new ApplyError(`could not fetch ${source.url}: ${error instanceof Error ? error.message : error}`)
  }
  const actual = new Bun.CryptoHasher("sha256").update(body).digest("hex")
  if (actual !== source.sha256) throw new ApplyError(`${source.url} has sha256 ${actual}, expected ${source.sha256}`)
  return body
}

async function renderEdits(theme: Theme, { dotfiles, catalog }: ApplyDeps, listed: string[], fetched: Edit[]): Promise<Edit[]> {
  const read = (rel: string) => readFile(join(dotfiles, rel), "utf8")
  const { ports } = theme
  const ezaPath = `${PATHS.ezaThemes}/${ports.eza.fileName}`
  const ezaTheme = fetched.find((e) => e.path === ezaPath)?.content ?? (await readFile(join(dotfiles, ezaPath)))
  const colors = deriveColors(await palette(theme, dotfiles, fetched), theme.appearance)
  const derivedHeader = `# ${MARKER}: Theme ${theme.id}, derived from its ghostty colours.`

  return [
    { path: PATHS.ghosttyDye, content: renderGhostty(theme) },
    { path: PATHS.nvimDye, content: renderLua(theme, catalog, listed) },
    { path: PATHS.dyeZsh, content: renderZsh(theme) },
    { path: PATHS.ezaTheme, content: ezaTheme },
    { path: PATHS.batNix, content: (await read(PATHS.batNix)).replace(BAT_THEME, (_, lead) => `${lead}${nixString(batName(theme))};`) },
    { path: PATHS.btopConf, content: (await read(PATHS.btopConf)).replace(BTOP_THEME, (_, lead) => `${lead}"${btopName(theme)}"`) },
    { path: PATHS.ghDash, content: setYamlPath(await read(PATHS.ghDash), ["theme", "colors"], ghDashColors(colors)) },
    { path: PATHS.bottom, content: replaceTomlTables(await read(PATHS.bottom), "colors", bottomColors(derivedHeader, colors)) },
    { path: PATHS.current, content: `${theme.id}\n` },
  ]
}

// A ghostty file Port being Installed by this Apply isn't in the dotfiles yet,
// so its Palette comes from the fetched file.
async function palette(theme: Theme, dotfiles: string, fetched: Edit[]): Promise<Palette> {
  const port = theme.ports.ghostty
  const pending = port.kind === "file" ? fetched.find((e) => e.path === `${PATHS.ghosttyThemes}/${port.fileName}`) : undefined
  const found = pending
    ? parseGhosttyTheme(typeof pending.content === "string" ? pending.content : new TextDecoder().decode(pending.content))
    : await loadPalette(theme, dotfiles)
  if (!found) throw new ApplyError(`${theme.name}'s ghostty Port has no readable Palette`)
  return found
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
