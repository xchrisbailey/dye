import type { BuiltinPort, FilePort, NvimPort, Theme } from "./catalog.ts"
import { MARKER } from "./setup.ts"

const HEADER = `${MARKER}. Rewritten on every Apply; edits here will be lost.`

/** The theme name a Target uses for a builtin or Installed file Port. */
export function portName(port: BuiltinPort | FilePort): string {
  return port.kind === "builtin" ? port.name : port.fileName
}

/**
 * The name bat (and delta) select a Theme by. bat names a theme from a
 * .tmTheme file after the file, without the extension - not after the file name.
 */
export function batName(theme: Theme): string {
  return theme.ports.bat.name
}

export function renderGhostty(theme: Theme): string {
  return `# ${HEADER}\n# Theme: ${theme.id}\ntheme = ${portName(theme.ports.ghostty)}\n`
}

// fzf layout options are preferences, not part of a Theme, so they stay fixed here
const FZF_LAYOUT = ["--highlight-line", "--info=inline-right", "--ansi", "--layout=reverse", "--border=none", "--multi"]

export function renderZsh(theme: Theme): string {
  const opts = [...FZF_LAYOUT, ...chunk(theme.ports.fzf.colors, 4).map((group) => `--color=${group.join(",")}`)]
  return [
    `# ${HEADER}`,
    `# Theme: ${theme.id}`,
    `export FZF_DEFAULT_OPTS="\\`,
    ...opts.map((opt, i) => `    ${opt}${i === opts.length - 1 ? `"` : " \\"}`),
    ...renderVivid(theme),
    // delta reads BAT_THEME (and bat's theme cache), so diffs follow the bat Port
    `export BAT_THEME="${batName(theme)}"`,
    "",
  ].join("\n")
}

function renderVivid(theme: Theme): string[] {
  const port = theme.ports.vivid
  if (port.kind === "builtin") {
    const name = shellWord(port.name)
    return [`_zcache vivid-${name} vivid generate ${name} && export LS_COLORS="$(<$REPLY)"`]
  }
  // a custom theme is generated from its file; listing it as a cache dependency
  // regenerates LS_COLORS when nix deploys a new version of the file
  const path = `~/.config/vivid/themes/${shellWord(port.fileName)}`
  return [
    `_zcache_deps=(${path})`,
    `_zcache vivid-${shellWord(port.fileName.replace(/\.ya?ml$/, ""))} vivid generate ${path} && export LS_COLORS="$(<$REPLY)"`,
    "_zcache_deps=()",
  ]
}

/** Repos of the nvim plugins already listed in dye.lua, so Installed plugins stay listed. */
export function listedPlugins(dyeLua: string): string[] {
  return [...dyeLua.matchAll(/^\s*(?:\{\s*)?"([\w.-]+\/[\w.-]+)",\s*$/gm)].map((m) => m[1] ?? "")
}

/**
 * dye.lua lists every Installed theme plugin. The active Theme's plugin loads at
 * startup and sets the colorscheme; the rest are lazy, so `:colorscheme` loads
 * them on demand.
 */
export function renderLua(theme: Theme, catalog: Theme[], listed: string[]): string {
  const active = theme.ports.nvim
  const byRepo = new Map<string, NvimPort>()
  for (const repo of [active.repo, ...listed]) {
    const port = repo === active.repo ? active : catalog.find((t) => t.ports.nvim.repo === repo)?.ports.nvim
    // a plugin whose Theme left the catalog can't be regenerated, so it drops out
    if (port && !byRepo.has(repo)) byRepo.set(repo, port)
  }

  const specs = [...byRepo.values()].map((port) => {
    const lines = [`\t\t"${port.repo}",`]
    if (port.name) lines.push(`\t\tname = ${lua(port.name)},`)
    if (port === active) {
      lines.push("\t\tlazy = false,", "\t\tpriority = 1000,")
      if (port.opts) lines.push(`\t\topts = ${lua(port.opts, 2)},`)
      lines.push("\t\tconfig = function(_, opts)")
      if (port.opts) lines.push(`\t\t\trequire(${lua(nvimModule(port))}).setup(opts)`)
      // some colorschemes (kanagawa-lotus) leave background alone, so the Theme's Appearance sets it
      lines.push(`\t\t\tvim.o.background = ${lua(theme.appearance)}`, `\t\t\tvim.cmd.colorscheme(${lua(port.colorscheme)})`, "\t\tend,")
    } else {
      lines.push("\t\tlazy = true,")
      if (port.opts) lines.push(`\t\topts = ${lua(port.opts, 2)},`)
    }
    return ["\t{", ...lines, "\t},"].join("\n")
  })

  return [`-- ${HEADER}`, `-- Theme: ${theme.id}`, "return {", ...specs, "}", ""].join("\n")
}

function nvimModule(port: NvimPort): string {
  return port.module ?? port.name ?? (port.repo.split("/")[1] ?? port.repo).replace(/\.nvim$|^nvim-/, "")
}

export function lua(value: unknown, depth = 0): string {
  const pad = "\t".repeat(depth + 1)
  const close = "\t".repeat(depth)
  if (typeof value === "string") return JSON.stringify(value)
  if (typeof value === "number" || typeof value === "boolean") return String(value)
  if (Array.isArray(value)) {
    if (value.length === 0) return "{}"
    return `{\n${value.map((v) => `${pad}${lua(v, depth + 1)},`).join("\n")}\n${close}}`
  }
  if (typeof value === "object" && value !== null) {
    const entries = Object.entries(value)
    if (entries.length === 0) return "{}"
    const key = (k: string) => (/^[A-Za-z_][A-Za-z0-9_]*$/.test(k) ? k : `[${JSON.stringify(k)}]`)
    return `{\n${entries.map(([k, v]) => `${pad}${key(k)} = ${lua(v, depth + 1)},`).join("\n")}\n${close}}`
  }
  throw new Error(`cannot write ${typeof value} as Lua`)
}

export function nixString(value: string): string {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\$\{/g, "\\${")}"`
}

export function btopName(theme: Theme): string {
  const port = theme.ports.btop
  return port.kind === "builtin" ? port.name : port.fileName.replace(/\.theme$/, "")
}

function shellWord(value: string): string {
  if (!/^[\w.-]+$/.test(value)) throw new Error(`unsafe shell word "${value}"`)
  return value
}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}
