import { mkdir, mkdtemp, readFile, realpath, rm, stat, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join, relative } from "node:path"
import type { TargetId, Theme } from "./catalog.ts"
import { atuinTheme, claudeTheme, herdrTheme, ompTheme } from "./derived.ts"
import { isMissing, PATHS } from "./dotfiles.ts"
import { MARKER } from "./setup.ts"
import { deriveColors, loadPalette, type Colors } from "./palette.ts"
import { firstLine } from "./rex.ts"
import type { System } from "./system.ts"

export type AppDeps = {
  home: string
  dotfiles: string
  system: System
  log: (line: string) => void
}

/** A file written in place under $HOME. */
type Write = { path: string; content: string }

type App = {
  target: TargetId
  /** the app's config directory under $HOME; the app is skipped when it's absent */
  dir: string
  writes: (theme: Theme, ctx: Ctx) => Promise<Write[]>
  /** gets running sessions onto the Theme, or says how they will */
  after?: (deps: AppDeps) => Promise<{ note?: string; warning?: string }>
}

type Ctx = AppDeps & { colors: () => Promise<Colors>; read: (path: string) => Promise<string | undefined> }

// Derived theme files are always written under this name and selected by it,
// so switching Themes rewrites one file instead of accumulating one per Theme.
const DERIVED = "dye"

const APPS: App[] = [
  {
    target: "opencode",
    dir: ".config/opencode",
    async writes(theme, ctx) {
      const path = ".config/opencode/cli.json"
      const config = parseJson(await ctx.read(path), path)
      config.theme = { name: theme.ports.opencode.name, mode: theme.appearance }
      return [{ path, content: `${JSON.stringify(config, null, 2)}\n` }]
    },
  },
  {
    target: "claude",
    dir: ".claude",
    async writes(theme, ctx) {
      const path = ".claude/settings.json"
      const settings = parseJson(await ctx.read(path), path)
      settings.theme = `custom:${DERIVED}`
      return [
        { path: `.claude/themes/${DERIVED}.json`, content: claudeTheme(theme.name, await ctx.colors(), theme.appearance) },
        { path, content: `${JSON.stringify(settings, null, 2)}\n` },
      ]
    },
  },
  {
    target: "codex",
    dir: ".codex",
    async writes(theme, ctx) {
      const port = theme.ports.codex
      const writes: Write[] = []
      let name: string
      if (port.kind === "builtin") {
        name = port.name
      } else {
        // the bat Port this shares was Installed into the dotfiles by the rebuild
        name = theme.id
        const tmTheme = await readFile(join(ctx.dotfiles, PATHS.batThemes, port.fileName), "utf8")
        writes.push({ path: `.codex/themes/${name}.tmTheme`, content: tmTheme })
      }
      const path = ".codex/config.toml"
      writes.push({ path, content: setTomlKey((await ctx.read(path)) ?? "", "tui", "theme", `"${name}"`) })
      return writes
    },
    after: async () => ({ note: "Codex picks up the new theme when a session restarts" }),
  },
  {
    target: "omp",
    dir: ".omp/agent",
    async writes(theme, ctx) {
      const port = theme.ports.omp
      const writes: Write[] = []
      let name: string
      if (port.kind === "builtin") {
        name = port.name
      } else {
        name = DERIVED
        writes.push({ path: `.omp/agent/themes/${DERIVED}.json`, content: ompTheme(DERIVED, await ctx.colors()) })
      }
      const path = ".omp/agent/config.yml"
      // the same theme for both, so omp shows it whatever background it detects
      writes.push({ path, content: setYamlBlock((await ctx.read(path)) ?? "", "theme", [`dark: ${name}`, `light: ${name}`]) })
      return writes
    },
  },
  {
    target: "herdr",
    dir: ".config/herdr",
    async writes(theme, ctx) {
      const path = ".config/herdr/config.toml"
      const block = `# ${MARKER}: Theme ${theme.id}, derived from its ghostty colours.\n${herdrTheme(await ctx.colors(), theme.appearance)}`
      const content = replaceTomlTables((await ctx.read(path)) ?? "", "theme", block)
      // herdr reloads the live file, so check the new one first rather than break a running server
      const scratch = await mkdtemp(join(tmpdir(), "dye-herdr-"))
      try {
        await writeFile(join(scratch, "config.toml"), content)
        const res = await ctx.system.exec("herdr", ["config", "check"], { env: { HERDR_CONFIG_PATH: join(scratch, "config.toml") } })
        if (res.code !== 0) throw new Error(`herdr config check rejected the new config: ${(res.stdout + res.stderr).trim()}`)
      } finally {
        await rm(scratch, { recursive: true, force: true })
      }
      return [{ path, content }]
    },
    async after({ system }) {
      const res = await system.exec("herdr", ["server", "reload-config"], { timeoutMs: 5_000 })
      // no running server means nothing to reload; it reads the file on start
      if (res.code !== 0 && !/not running|no such file|connect/i.test(res.stderr)) return { warning: `herdr did not reload: ${firstLine(res.stderr)}` }
      return {}
    },
  },
  {
    target: "atuin",
    dir: ".config/atuin",
    async writes(theme, ctx) {
      const path = ".config/atuin/config.toml"
      return [
        { path: `.config/atuin/themes/${DERIVED}.toml`, content: atuinTheme(DERIVED, await ctx.colors()) },
        { path, content: setTomlKey((await ctx.read(path)) ?? "", "theme", "name", `"${DERIVED}"`) },
      ]
    },
  },
]

/**
 * Writes the Targets whose apps own their config (ADR 0002), after the rebuild
 * succeeded. Each app is independent: a failure is a warning and the rest still
 * run. Files that are writable links into the dotfiles are staged.
 */
export async function applyApps(theme: Theme, deps: AppDeps): Promise<string[]> {
  const warnings: string[] = []
  const warn = (msg: string) => {
    warnings.push(msg)
    deps.log(`warning: ${msg}`)
  }
  let colors: Colors | undefined
  const ctx: Ctx = {
    ...deps,
    async colors() {
      if (colors) return colors
      const palette = await loadPalette(theme, deps.dotfiles)
      if (!palette) throw new Error(`no ghostty Palette for ${theme.name}`)
      colors = deriveColors(palette, theme.appearance)
      return colors
    },
    read: (path) => readOptional(join(deps.home, path)),
  }

  for (const app of APPS) {
    if (!(await exists(join(deps.home, app.dir)))) continue
    try {
      const writes = await app.writes(theme, ctx)
      for (const w of writes) {
        const path = join(deps.home, w.path)
        if ((await readOptional(path)) === w.content) continue
        await mkdir(dirname(path), { recursive: true })
        // writeFile follows symlinks, so a writable link updates its repo file
        await writeFile(path, w.content)
        await stageIfInDotfiles(path, deps)
      }
      deps.log(`themed ${app.target}`)
      const after = await app.after?.(deps)
      if (after?.note) deps.log(after.note)
      if (after?.warning) warn(after.warning)
    } catch (error) {
      warn(`${app.target}: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  return warnings
}

/** Config files the apps above write that the dotfiles may track as writable links. */
const LINKABLE = [".config/opencode/cli.json", ".omp/agent/config.yml", ".config/herdr/config.toml", ".config/atuin/config.toml"]

/**
 * Notes for `dye check`: a writable link an app replaced with a regular file
 * (by saving through a temp file and rename) no longer updates the repo, and
 * the next switch would back the app's copy up and restore the old one.
 */
export async function checkLinks(home: string, dotfiles: string): Promise<string[]> {
  const notes: string[] = []
  for (const rel of LINKABLE) {
    if (!(await exists(join(dotfiles, "home", rel)))) continue
    const live = join(home, rel)
    let target: string | undefined
    try {
      target = await realpath(live)
    } catch {
      continue
    }
    if (target !== (await realpath(join(dotfiles, "home", rel)))) {
      notes.push(`~/${rel} is no longer a link into the dotfiles; its app may have replaced it. Compare it with home/${rel}, then darwin-rebuild switch.`)
    }
  }
  return notes
}

async function stageIfInDotfiles(path: string, { dotfiles, system }: AppDeps) {
  const real = await realpath(path)
  const root = await realpath(dotfiles)
  const rel = relative(root, real)
  if (rel.startsWith("..")) return
  await system.exec("git", ["-C", root, "add", "--", rel])
}

function parseJson(text: string | undefined, path: string): Record<string, unknown> {
  if (text === undefined || text.trim() === "") return {}
  const parsed: unknown = JSON.parse(text)
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) throw new Error(`${path} is not a JSON object`)
  return Object.fromEntries(Object.entries(parsed))
}

/** Sets `key = value` in `[table]`, adding the key or the table when missing. Other lines are untouched. */
export function setTomlKey(toml: string, table: string, key: string, value: string): string {
  const lines = toml.split("\n")
  const header = lines.findIndex((l) => l.trim() === `[${table}]`)
  if (header < 0) {
    const body = toml.replace(/\n*$/, "")
    return `${body}${body ? "\n\n" : ""}[${table}]\n${key} = ${value}\n`
  }
  let end = lines.findIndex((l, i) => i > header && /^\s*\[/.test(l))
  if (end < 0) end = lines.length
  const keyLine = lines.findIndex((l, i) => i > header && i < end && new RegExp(`^\\s*${key}\\s*=`).test(l))
  if (keyLine >= 0) lines[keyLine] = `${key} = ${value}`
  else lines.splice(header + 1, 0, `${key} = ${value}`)
  return lines.join("\n")
}

/**
 * Replaces `[table]` and its `[table.*]` subtables (with comments directly
 * above them) by `block`; appends the block when the table is missing.
 */
export function replaceTomlTables(toml: string, table: string, block: string): string {
  const lines = toml.split("\n")
  const isOurs = (l: string) => l.trim() === `[${table}]` || l.trim().startsWith(`[${table}.`)
  const start = lines.findIndex(isOurs)
  if (start < 0) {
    const body = toml.replace(/\n*$/, "")
    return `${body}${body ? "\n\n" : ""}${block}\n`
  }
  let from = start
  while (from > 0 && /^\s*#/.test(lines[from - 1] ?? "")) from--
  let to = start + 1
  for (; to < lines.length; to++) {
    const l = lines[to] ?? ""
    if (/^\s*\[/.test(l) && !isOurs(l)) break
  }
  // keep the comments and blank lines that introduce the next table
  while (to > start + 1 && /^\s*(#.*)?$/.test(lines[to - 1] ?? "")) to--
  return [...lines.slice(0, from), block, ...lines.slice(to)].join("\n")
}

/** Replaces a top-level YAML mapping `key:` and its indented lines; appends it when missing. */
export function setYamlBlock(yaml: string, key: string, entries: string[]): string {
  const lines = yaml.split("\n")
  const start = lines.findIndex((l) => new RegExp(`^${key}:`).test(l))
  const block = [`${key}:`, ...entries.map((e) => `  ${e}`)]
  if (start < 0) {
    const body = yaml.replace(/\n*$/, "")
    return `${body}${body ? "\n" : ""}${block.join("\n")}\n`
  }
  let end = start + 1
  while (end < lines.length && /^\s+\S/.test(lines[end] ?? "")) end++
  return [...lines.slice(0, start), ...block, ...lines.slice(end)].join("\n")
}

async function readOptional(path: string): Promise<string | undefined> {
  try {
    return await readFile(path, "utf8")
  } catch (error) {
    if (isMissing(error)) return undefined
    throw error
  }
}

async function exists(path: string): Promise<boolean> {
  try {
    await stat(path)
    return true
  } catch {
    return false
  }
}
