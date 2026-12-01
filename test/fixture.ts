import { mkdir, mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import type { ExecResult, System } from "../src/system.ts"

/** A dotfiles repo shaped like the real one after the dye migration, committed to git. */
export const FIXTURE_FILES: Record<string, string> = {
  "home/.config/ghostty/config": "font-size = 14\n\nconfig-file = ~/.config/ghostty/dye.conf\n\nkeybind = cmd+s>r=reload_config\n",
  "home/.config/ghostty/dye.conf": "# Managed by dye. Rewritten on every Apply; edits here will be lost.\ntheme = Catppuccin Mocha\n",
  "home/.config/nvim/lua/plugins/dye.lua":
    '-- Managed by dye. Rewritten on every Apply; edits here will be lost.\nreturn {\n\t"catppuccin/nvim",\n\tname = "catppuccin",\n\tlazy = false,\n}\n',
  "home/.config/dye/dye.zsh": '# Managed by dye. Rewritten on every Apply; edits here will be lost.\nexport FZF_DEFAULT_OPTS="--color=bg:#1e1e2e"\n',
  "home/.zshrc": "_dye_zsh=~/.config/dye/dye.zsh\n_dye_load() { source $_dye_zsh }\n",
  "modules/home/programs.nix":
    '{ ... }:\n{\n  programs.fzf.enable = true;\n\n  programs.bat = {\n    enable = true;\n\n    config = {\n      theme = "Dracula";\n      style = "numbers";\n    };\n  };\n}\n',
  "home/.config/btop/btop.conf": '#* Name of a btop theme\ncolor_theme = "tokyo-storm"\n\ntheme_background = True\n',
  "home/Library/Application Support/eza/theme.yml": 'colourful: true\nfilekinds:\n  normal: {foreground: "#c0caf5"}\n',
  "home/.config/gh-dash/config.yml":
    'keybindings: {}\ntheme:\n  colors:\n    text:\n      primary: "#cdd6f4"\n    border:\n      primary: "#f5c2e7"\n  ui:\n    sectionsShowCount: true\npager:\n  diff: "delta"\n',
  "home/.config/bottom/bottom.toml": '[flags]\nrate = "1s"\n\n# theming\n\n[colors]\ntable_header_color = "#f5e0dc"\ncpu_core_colors = [\n  "#f38ba8",\n]\n\n[[row]]\nratio = 30\n',
}

export async function makeDotfiles(files: Record<string, string> = FIXTURE_FILES): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "dye-dotfiles-"))
  for (const [rel, content] of Object.entries(files)) {
    await mkdir(dirname(join(dir, rel)), { recursive: true })
    await writeFile(join(dir, rel), content)
  }
  const git = (...args: string[]) => Bun.spawnSync(["git", "-C", dir, ...args], { stdout: "ignore", stderr: "ignore" })
  git("init", "-q")
  git("add", "-A")
  git("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "init")
  return dir
}

export type Call = { cmd: string; args: string[] }
export type Handler = (cmd: string, args: string[]) => ExecResult | undefined

const ok = (stdout = ""): ExecResult => ({ code: 0, stdout, stderr: "" })

/** `defaults export` output for Rex holding these imported themes. */
export function rexDefaults(themes: { name: string; sourceFile?: string }[]): string {
  const json = JSON.stringify(
    themes.map((t, i) => ({ id: `custom-${i}`, name: t.name, source: t.sourceFile ? { ghosttyFile: { fileName: t.sourceFile } } : {} })),
  )
  return `<plist><dict>\n\t<key>Workspace.customThemes</key>\n\t<data>\n\t${Buffer.from(json).toString("base64")}\n\t</data>\n</dict></plist>\n`
}

const REX_THEMES = rexDefaults([{ name: "catppuccin-mocha" }, { name: "catppuccin-latte" }])

const REX_CLIENTS = JSON.stringify({
  clients: [{ client_id: "client:app", info: { kind: "app" }, connection_state: "connected" }],
})

/**
 * A System where every external tool succeeds: Rex is running with Remote Control on,
 * ghostty validates, and the rebuild passes. Pass handlers to override specific commands.
 */
export function stubSystem(opts: { handlers?: Handler[]; files?: Record<string, Uint8Array | string>; rebuild?: number; confirm?: boolean } = {}) {
  const calls: Call[] = []
  const fetched: string[] = []
  const confirms: string[] = []
  const system: System = {
    async exec(cmd, args) {
      calls.push({ cmd, args })
      if (cmd === "git") {
        const proc = Bun.spawnSync(["git", ...args])
        return { code: proc.exitCode, stdout: proc.stdout.toString(), stderr: proc.stderr.toString() }
      }
      for (const handler of opts.handlers ?? []) {
        const res = handler(cmd, args)
        if (res) return res
      }
      if (cmd.endsWith("/rex") && args.includes("ls")) return ok(REX_CLIENTS)
      if (cmd === "defaults") return ok(REX_THEMES)
      return ok()
    },
    async interactive(cmd, args) {
      calls.push({ cmd, args })
      return opts.rebuild ?? 0
    },
    async fetch(url) {
      fetched.push(url)
      const body = opts.files?.[url]
      if (body === undefined) throw new Error(`GET ${url}: 404`)
      return typeof body === "string" ? new TextEncoder().encode(body) : body
    },
    async confirm(question) {
      confirms.push(question)
      return opts.confirm ?? true
    },
  }
  return { system, calls, fetched, confirms }
}

export function git(dir: string, ...args: string[]): string {
  return Bun.spawnSync(["git", "-C", dir, ...args]).stdout.toString()
}
