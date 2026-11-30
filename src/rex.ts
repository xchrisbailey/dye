import type { Theme } from "./catalog.ts"
import { GHOSTTY_THEMES, REX_BIN, type System } from "./system.ts"
import { join } from "node:path"
import { PATHS } from "./dotfiles.ts"

// --autostart=false so dye never starts a Rex server as a side effect
const base = ["--autostart=false"]

/** The id of the connected Rex.app client, or an error message. */
export async function findRexApp(system: System): Promise<{ id: string } | { error: string }> {
  const res = await system.exec(REX_BIN, [...base, "client", "ls", "--json"])
  if (res.code !== 0) return { error: `rex CLI failed: ${firstLine(res.stderr) || `exit ${res.code}`}` }
  let parsed: unknown
  try {
    parsed = JSON.parse(res.stdout)
  } catch {
    return { error: "rex client ls returned invalid JSON" }
  }
  const clients = typeof parsed === "object" && parsed !== null && "clients" in parsed && Array.isArray(parsed.clients) ? parsed.clients : []
  for (const client of clients) {
    if (client?.info?.kind === "app" && client?.connection_state === "connected" && typeof client.client_id === "string") {
      return { id: client.client_id }
    }
  }
  return { error: "Rex.app is not running" }
}

/** Run a Rex client action. Rex refuses these unless Remote Control is on in its settings. */
export function rexDo(system: System, clientId: string, action: string, args: Record<string, string> = {}) {
  const pairs = Object.entries(args).map(([k, v]) => `${k}=${v}`)
  return system.exec(REX_BIN, [...base, "-C", clientId, "do", action, ...pairs])
}

export type RexTheme = { id: string; name: string; sourceFile?: string }

/**
 * Rex keeps imported themes in its preferences as a JSON blob. Reading them is
 * the only way to tell whether a Theme was already imported; there is no CLI
 * action that lists themes.
 */
export async function listRexThemes(system: System): Promise<RexTheme[]> {
  const res = await system.exec("defaults", ["export", "com.superlogical.rex", "-"])
  if (res.code !== 0) return []
  const data = res.stdout.match(/<key>Workspace\.customThemes<\/key>\s*<data>([^<]*)<\/data>/)?.[1]
  if (!data) return []
  let parsed: unknown
  try {
    parsed = JSON.parse(Buffer.from(data.replace(/\s+/g, ""), "base64").toString("utf8"))
  } catch {
    return []
  }
  if (!Array.isArray(parsed)) return []
  return parsed.flatMap((t) => {
    if (typeof t?.id !== "string" || typeof t?.name !== "string") return []
    const source = t.source?.ghosttyFile?.fileName ?? t.source?.itermFile?.fileName
    return [{ id: t.id, name: t.name, sourceFile: typeof source === "string" ? source : undefined }]
  })
}

/**
 * Finds a Theme among Rex's themes. Rex names a theme imported from a ghostty
 * file "Imported Theme", so the source file name is matched as well as the name.
 */
export function findRexTheme(themes: RexTheme[], theme: Theme): RexTheme | undefined {
  const wanted = new Set([normalize(theme.ports.rex.name), normalize(ghosttyFileName(theme))])
  return themes.find((t) => wanted.has(normalize(t.name)) || (t.sourceFile !== undefined && wanted.has(normalize(t.sourceFile))))
}

/** The ghostty theme file Rex imports a Theme from. */
export function ghosttyThemeFile(theme: Theme, dotfiles: string): string {
  const port = theme.ports.ghostty
  return port.kind === "builtin" ? join(GHOSTTY_THEMES, port.name) : join(dotfiles, PATHS.ghosttyThemes, port.fileName)
}

function ghosttyFileName(theme: Theme): string {
  const port = theme.ports.ghostty
  return port.kind === "builtin" ? port.name : port.fileName
}

function normalize(name: string): string {
  return name.toLowerCase().replace(/\.(conf|itermcolors)$/, "").replace(/[^a-z0-9]/g, "")
}

export function firstLine(text: string): string {
  return text.trim().split("\n")[0] ?? ""
}
