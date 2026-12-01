import { BUNDLED_FILES, THEME_SOURCES } from "../themes/index.ts"

export const TARGETS = ["ghostty", "rex", "nvim", "bat", "fzf", "vivid", "eza", "btop", "opencode", "claude", "codex", "omp", "herdr", "atuin", "gh-dash", "bottom", "delta"] as const
export type TargetId = (typeof TARGETS)[number]

export type Appearance = "light" | "dark"

/** A Port the Target already ships, referenced by name. */
export type BuiltinPort = { kind: "builtin"; name: string }
/**
 * A Port file Installed into the dotfiles: fetched from a commit-pinned URL, or
 * bundled in dye (themes/ports/) when no upstream port exists.
 */
export type FilePort = { kind: "file"; fileName: string; source: FileSource }
export type FileSource = { kind: "url"; url: string; sha256: string } | { kind: "bundled"; path: string; content: string }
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
/** Generated from the Theme's Palette when the Target is written. */
export type DerivedPort = { kind: "derived" }
export type RexPort = { kind: "rex"; name: string }

export type Ports = {
  ghostty: BuiltinPort | FilePort
  rex: RexPort
  nvim: NvimPort
  bat: BuiltinPort | (FilePort & { name: string })
  fzf: FzfPort
  vivid: BuiltinPort | FilePort
  eza: FilePort
  btop: BuiltinPort | FilePort
  opencode: BuiltinPort
  claude: DerivedPort
  /** defaults to the bat file Port: Codex reads the same .tmTheme files */
  codex: BuiltinPort | FilePort
  /** defaults to Derived */
  omp: BuiltinPort | DerivedPort
  herdr: DerivedPort
  atuin: DerivedPort
  "gh-dash": DerivedPort
  bottom: DerivedPort
  /** follows the bat Port through BAT_THEME */
  delta: DerivedPort
}

export type Theme = {
  id: string
  name: string
  family: string
  appearance: Appearance
  ports: Ports
}

export class CatalogError extends Error {}

export function loadCatalog(sources: Record<string, unknown> = THEME_SOURCES, bundled: Record<string, string> = BUNDLED_FILES): Theme[] {
  const catalog = Object.entries(sources)
    .map(([id, raw]) => parseTheme(id, raw, bundled))
    .sort((a, b) => a.family.localeCompare(b.family) || a.name.localeCompare(b.name))
  checkFileNames(catalog)
  return catalog
}

// Installed files share one folder per Target, so two Themes may only use the
// same file name when it is the same file.
function checkFileNames(catalog: Theme[]) {
  const seen = new Map<string, { theme: string; source: string }>()
  for (const theme of catalog) {
    for (const [target, port] of Object.entries(theme.ports)) {
      if (port.kind !== "file") continue
      const key = `${target}/${port.fileName}`
      const source = port.source.kind === "url" ? port.source.sha256 : port.source.content
      const other = seen.get(key)
      if (other && other.source !== source) {
        throw new CatalogError(`Theme "${theme.id}": [${target}] file ${port.fileName} differs from the one Theme "${other.theme}" uses`)
      }
      seen.set(key, { theme: theme.id, source })
    }
  }
}

export function findTheme(catalog: Theme[], id: string): Theme | undefined {
  return catalog.find((theme) => theme.id === id)
}

function parseTheme(id: string, raw: unknown, bundled: Record<string, string>): Theme {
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
    return parseFile(table, bundled, fail)
  }

  const bat = port("bat")
  const batName = (value: unknown) => {
    const name = required(value, () => bat.fail(`needs a theme name`))
    // exported as BAT_THEME inside a shell string
    if (!/^[\w .+-]+$/.test(name)) throw bat.fail(`theme name "${name}" may only use letters, digits, spaces and . + - _`)
    return name
  }
  const batPort: Ports["bat"] =
    bat.table.builtin !== undefined
      ? { kind: "builtin", name: batName(bat.table.builtin) }
      : batFile(parseFile(bat.table, bundled, bat.fail), batName(required(bat.table.name, () => bat.fail(`needs "name", the theme name bat lists`))), bat.fail)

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
  const optionalBuiltin = (target: TargetId): BuiltinPort | undefined => {
    if (t[target] === undefined) return undefined
    const { table, fail } = port(target)
    return { kind: "builtin", name: required(table.builtin, () => fail(`needs "builtin"`)) }
  }
  const codex =
    optionalBuiltin("codex") ??
    (batPort.kind === "file" ? { kind: "file" as const, fileName: batPort.fileName, source: batPort.source } : undefined)
  if (!codex) throw fail(`[codex] needs "builtin" when bat uses a builtin theme`)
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
      vivid: builtinOrFile("vivid"),
      eza: parseFile(eza.table, bundled, eza.fail),
      btop: builtinOrFile("btop"),
      opencode: { kind: "builtin", name: required(port("opencode").table.builtin, () => fail(`[opencode] needs "builtin"`)) },
      claude: { kind: "derived" },
      codex,
      omp: optionalBuiltin("omp") ?? { kind: "derived" },
      herdr: { kind: "derived" },
      atuin: { kind: "derived" },
      "gh-dash": { kind: "derived" },
      bottom: { kind: "derived" },
      delta: { kind: "derived" },
    },
  }
}

// sent to running nvims inside a Vimscript string, so restricted to plain names
function colorscheme(value: unknown, fail: (msg: string) => Error): string {
  const name = str(value)
  if (!name || !/^[\w.-]+$/.test(name)) throw fail(`"colorscheme" must be a plain name`)
  return name
}

// bat lists a .tmTheme file's theme under the file's name without the
// extension, so that is the only name the bat config can select it by
function batFile(port: FilePort, name: string, fail: (msg: string) => Error): FilePort & { name: string } {
  const stem = port.fileName.replace(/\.tmTheme$/, "")
  if (name !== stem) throw fail(`"name" must be "${stem}", the file name bat lists the theme under`)
  return { ...port, name }
}

// Ports are written into the dotfiles and built by nix, so a fetched file must
// be reproducible: pinned to a commit and checked against a hash.
function parseFile(table: Record<string, unknown>, bundled: Record<string, string>, fail: (msg: string) => Error): FilePort {
  const path = str(table.bundled)
  if (path) {
    const content = bundled[path]
    if (content === undefined) throw fail(`bundled file "${path}" is not in themes/ports (import it in themes/index.ts)`)
    return { kind: "file", fileName: fileNameOf(path, fail), source: { kind: "bundled", path, content } }
  }
  const url = str(table.url)
  if (!url) throw fail(`needs "builtin", "url" or "bundled"`)
  if (!/^https:\/\/.+\/[0-9a-f]{40}\/.+/.test(url)) throw fail(`"url" must be https and pinned to a full commit sha`)
  const sha256 = str(table.sha256)?.toLowerCase()
  if (!sha256 || !/^[0-9a-f]{64}$/.test(sha256)) throw fail(`"sha256" must be 64 hex characters`)
  return { kind: "file", fileName: fileNameOf(url, fail), source: { kind: "url", url, sha256 } }
}

function fileNameOf(pathOrUrl: string, fail: (msg: string) => Error): string {
  const fileName = decodeURIComponent(pathOrUrl.split("/").pop() ?? "")
  if (!fileName || fileName.startsWith(".") || fileName.includes("/")) throw fail(`"${pathOrUrl}" must end in a file name`)
  return fileName
}

function record(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? Object.fromEntries(Object.entries(value)) : undefined
}

function str(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() !== "" ? value : undefined
}
