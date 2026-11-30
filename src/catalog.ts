import { THEME_SOURCES } from "../themes/index.ts"

export const TARGETS = ["ghostty", "rex", "nvim", "bat", "fzf", "vivid", "eza", "btop"] as const
export type TargetId = (typeof TARGETS)[number]

export type Appearance = "light" | "dark"

/** A Port the Target already ships, referenced by name. */
export type BuiltinPort = { kind: "builtin"; name: string }
/** A Port fetched from a commit-pinned URL and Installed into the dotfiles. */
export type FilePort = { kind: "file"; url: string; sha256: string; fileName: string }
export type NvimPort = {
  kind: "nvim"
  repo: string
  /** lazy.nvim plugin name; defaults to the repo's basename */
  name?: string
  /** Lua module whose setup() takes opts; defaults to name */
  module?: string
  colorscheme: string
  opts?: Record<string, unknown>
}
export type FzfPort = { kind: "fzf"; colors: string[] }
export type RexPort = { kind: "rex"; name: string }

export type Ports = {
  ghostty: BuiltinPort | FilePort
  rex: RexPort
  nvim: NvimPort
  bat: BuiltinPort | (FilePort & { name: string })
  fzf: FzfPort
  vivid: BuiltinPort
  eza: FilePort
  btop: BuiltinPort | FilePort
}

export type Theme = {
  id: string
  name: string
  family: string
  appearance: Appearance
  ports: Ports
}

export class CatalogError extends Error {}

export function loadCatalog(sources: Record<string, unknown> = THEME_SOURCES): Theme[] {
  return Object.entries(sources)
    .map(([id, raw]) => parseTheme(id, raw))
    .sort((a, b) => a.family.localeCompare(b.family) || a.name.localeCompare(b.name))
}

export function findTheme(catalog: Theme[], id: string): Theme | undefined {
  return catalog.find((theme) => theme.id === id)
}

function parseTheme(id: string, raw: unknown): Theme {
  const fail = (msg: string) => new CatalogError(`Theme "${id}": ${msg}`)
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) throw fail("id must be lowercase words joined by dashes")
  const t = record(raw)
  if (!t) throw fail("not a table")
  const appearance = t.appearance
  if (appearance !== "light" && appearance !== "dark") throw fail(`appearance must be "light" or "dark"`)

  const port = (target: TargetId) => {
    if (t[target] === undefined) throw fail(`no Port for Target "${target}"`)
    const table = record(t[target])
    if (!table) throw fail(`[${target}] must be a table`)
    return { table, fail: (msg: string) => fail(`[${target}] ${msg}`) }
  }
  const required = (value: unknown, error: () => Error) => {
    const s = str(value)
    if (!s) throw error()
    return s
  }

  const builtinOrFile = (target: TargetId): BuiltinPort | FilePort => {
    const { table, fail } = port(target)
    if (table.builtin !== undefined) return { kind: "builtin", name: required(table.builtin, () => fail(`"builtin" must be a name`)) }
    return parseFile(table, fail)
  }

  const bat = port("bat")
  const batPort: Ports["bat"] =
    bat.table.builtin !== undefined
      ? { kind: "builtin", name: required(bat.table.builtin, () => bat.fail(`"builtin" must be a name`)) }
      : { ...parseFile(bat.table, bat.fail), name: required(bat.table.name, () => bat.fail(`needs "name", the theme name inside the file`)) }

  const nvim = port("nvim")
  const repo = str(nvim.table.plugin)
  if (!repo || !/^[\w.-]+\/[\w.-]+$/.test(repo)) throw nvim.fail(`"plugin" must be "owner/repo"`)
  const opts = nvim.table.opts === undefined ? undefined : record(nvim.table.opts)
  if (nvim.table.opts !== undefined && !opts) throw nvim.fail(`"opts" must be a table`)

  const fzf = port("fzf")
  const rawColors: unknown[] = Array.isArray(fzf.table.colors) ? fzf.table.colors : []
  const colors = rawColors.filter((c): c is string => typeof c === "string" && /^[\w+-]+:[\w#:-]+$/.test(c))
  if (colors.length === 0 || colors.length !== rawColors.length) {
    throw fzf.fail(`"colors" must be a list like ["bg:#1e1e2e", ...]`)
  }

  const rex = port("rex")
  const vivid = port("vivid")
  const eza = port("eza")
  return {
    id,
    name: required(t.name, () => fail(`needs "name"`)),
    family: required(t.family, () => fail(`needs "family"`)),
    appearance,
    ports: {
      ghostty: builtinOrFile("ghostty"),
      rex: { kind: "rex", name: required(rex.table.name, () => rex.fail(`needs "name"`)) },
      nvim: {
        kind: "nvim",
        repo,
        name: str(nvim.table.name),
        module: str(nvim.table.module),
        colorscheme: colorscheme(nvim.table.colorscheme, nvim.fail),
        opts,
      },
      bat: batPort,
      fzf: { kind: "fzf", colors },
      vivid: { kind: "builtin", name: required(vivid.table.builtin, () => vivid.fail(`needs "builtin"`)) },
      eza: parseFile(eza.table, eza.fail),
      btop: builtinOrFile("btop"),
    },
  }
}

// sent to running nvims inside a Vimscript string, so restricted to plain names
function colorscheme(value: unknown, fail: (msg: string) => Error): string {
  const name = str(value)
  if (!name || !/^[\w.-]+$/.test(name)) throw fail(`"colorscheme" must be a plain name`)
  return name
}

// Ports are written into the dotfiles and built by nix, so a fetched file must
// be reproducible: pinned to a commit and checked against a hash.
function parseFile(table: Record<string, unknown>, fail: (msg: string) => Error): FilePort {
  const url = str(table.url)
  if (!url) throw fail(`needs "builtin" or "url"`)
  if (!/^https:\/\/.+\/[0-9a-f]{40}\/.+/.test(url)) throw fail(`"url" must be https and pinned to a full commit sha`)
  const sha256 = str(table.sha256)?.toLowerCase()
  if (!sha256 || !/^[0-9a-f]{64}$/.test(sha256)) throw fail(`"sha256" must be 64 hex characters`)
  const fileName = decodeURIComponent(url.split("/").pop() ?? "")
  if (!fileName || fileName.startsWith(".") || fileName.includes("/")) throw fail(`"url" must end in a file name`)
  return { kind: "file", url, sha256, fileName }
}

function record(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? Object.fromEntries(Object.entries(value)) : undefined
}

function str(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() !== "" ? value : undefined
}
