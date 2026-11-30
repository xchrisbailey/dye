import { REX_BIN, type System } from "./system.ts"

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

export function firstLine(text: string): string {
  return text.trim().split("\n")[0] ?? ""
}
