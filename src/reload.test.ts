import { describe, expect, test } from "bun:test"
import { mkdir, mkdtemp } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { stubSystem, type Call } from "../test/fixture.ts"
import { findTheme, loadCatalog, type Theme } from "./catalog.ts"
import { reload } from "./reload.ts"
import type { ExecResult } from "./system.ts"

const latte = (() => {
  const found = findTheme(loadCatalog(), "catppuccin-latte")
  if (!found) throw new Error("no latte")
  return found
})()

/** A directory shaped like $TMPDIR/nvim.$USER holding live unix sockets. */
async function socketDir(count: number) {
  const dir = await mkdtemp(join(tmpdir(), "dye-nvim-"))
  const paths: string[] = []
  for (let i = 0; i < count; i++) {
    await mkdir(join(dir, `x${i}`))
    const path = join(dir, `x${i}`, `nvim.${100 + i}.0`)
    Bun.listen({ unix: path, socket: { data() {} } })
    paths.push(path)
  }
  return { dir, paths }
}

async function run(opts: { handlers?: ((cmd: string, args: string[]) => ExecResult | undefined)[]; rexImport?: boolean; sockets?: number; theme?: Theme } = {}) {
  const sockets = await socketDir(opts.sockets ?? 0)
  const stub = stubSystem({ handlers: opts.handlers })
  const lines: string[] = []
  const warnings = await reload(opts.theme ?? latte, {
    dotfiles: "/dotfiles",
    system: stub.system,
    log: (l) => lines.push(l),
    rexImport: opts.rexImport ?? false,
    nvimSocketDir: sockets.dir,
  })
  const rex = stub.calls.filter((c) => c.cmd.endsWith("/rex") && c.args.includes("do")).map((c: Call) => c.args.slice(c.args.indexOf("do") + 1))
  return { ...stub, lines, warnings, rex, sockets: sockets.paths }
}

const fail = (stderr: string, stdout = ""): ExecResult => ({ code: 1, stdout, stderr })

describe("live reload", () => {
  test("reloads ghostty, every running nvim, and switches Rex by theme id", async () => {
    const t = await run({ sockets: 2, handlers: [(cmd) => (cmd === "osascript" ? { code: 0, stdout: "reloaded\n", stderr: "" } : undefined)] })

    expect(t.warnings).toEqual([])
    expect(t.lines).toEqual(["reloaded ghostty", "reloaded 2 nvim instances", "switched Rex"])
    const nvim = t.calls.filter((c) => c.cmd === "nvim")
    expect(nvim.map((c) => c.args[1]).sort()).toEqual(t.sockets.sort())
    expect(nvim[0]?.args.slice(2)).toEqual(["--remote-expr", "execute('set background=light | colorscheme catppuccin-latte')"])
    // the stub's Rex has catppuccin-latte as its second imported theme
    expect(t.rex).toEqual([["client.theme.change", "name=custom-1"]])
  })

  test("a Theme Rex lacks is imported from its ghostty file instead", async () => {
    const t = await run({ rexImport: true })
    expect(t.rex).toEqual([["client.theme.import", "path=/Applications/Ghostty.app/Contents/Resources/ghostty/themes/Catppuccin Latte"]])
  })

  test("failures are warnings, and dead nvim sockets are skipped quietly", async () => {
    const t = await run({
      sockets: 2,
      handlers: [
        (cmd) => (cmd === "osascript" ? fail("execution error: Not authorized to send Apple events to Ghostty. (-1743)") : undefined),
        (cmd, args) => {
          if (cmd !== "nvim") return undefined
          return args[1]?.endsWith("nvim.100.0") ? fail("connection refused") : fail("", "E185: Cannot find color scheme 'catppuccin-latte'")
        },
        (cmd, args) => (cmd.endsWith("/rex") && args.includes("client.theme.change") ? fail("Remote Control is off") : undefined),
      ],
    })
    expect(t.warnings).toEqual([
      expect.stringMatching(/^ghostty did not reload: .*Automation\)$/),
      expect.stringMatching(/nvim\.101\.0 could not load catppuccin-latte; restart it/),
      "rex did not switch theme: Remote Control is off",
    ])
  })

  test("Rex not running is not a warning", async () => {
    const t = await run({ handlers: [(cmd, args) => (cmd.endsWith("/rex") && args.includes("ls") ? { code: 0, stdout: '{"clients":[]}', stderr: "" } : undefined)] })
    expect(t.warnings).toEqual([])
    expect(t.rex).toEqual([])
  })
})
