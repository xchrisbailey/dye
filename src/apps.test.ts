import { describe, expect, test } from "bun:test"
import { lstat, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { FIXTURE_FILES, git, makeDotfiles, stubSystem, type Handler } from "../test/fixture.ts"
import { applyApps, checkLinks } from "./apps.ts"
import { findTheme, loadCatalog, type Theme } from "./catalog.ts"
import { PATHS } from "./dotfiles.ts"

const catalog = loadCatalog()
function theme(id: string): Theme {
  const found = findTheme(catalog, id)
  if (!found) throw new Error(`no Theme ${id}`)
  return found
}

// trimmed copies of the real configs, with the settings around the theme kept
// so the tests show they survive
const HOME_FILES: Record<string, string> = {
  ".claude/settings.json": JSON.stringify({ model: "opus", theme: "custom:catppuccin-mocha", autoMode: { environment: ["x"] } }, null, 2),
  ".codex/config.toml": 'model = "gpt"\n\n[projects."/Users/me/dev/a"]\ntrust_level = "trusted"\n\n[tui]\ntheme = "catppuccin-mocha"\nanimations = true\n',
  ".omp/agent/config.yml": "modelRoles:\n  default: anthropic/x\nsymbolPreset: nerd\ntheme:\n  dark: dark-catppuccin\nsetupVersion: 2\n",
  ".config/herdr/config.toml":
    'onboarding = false\n\n[theme]\nname = "catppuccin"\n\nauto_switch = false\n\n# Catppuccin Mocha\n[theme.custom]\naccent = "#cba6f7"\n\n[keys]\nprefix = "ctrl+a"\n',
  ".config/atuin/config.toml": 'enter_accept = true\n\n# [theme]\n# name = "autumn"\n\n[ai]\nenabled = true\n',
}
// opencode's config is a writable link into the dotfiles, as the dotfiles set it up
const LINKED = { "home/.config/opencode/cli.json": JSON.stringify({ theme: { name: "catppuccin", mode: "dark" }, tabs: { layout: "vertical" } }, null, 2) }

async function setup(opts: { files?: Record<string, string>; batFile?: string; handlers?: Handler[] } = {}) {
  const home = await mkdtemp(join(tmpdir(), "dye-home-"))
  const dotfiles = await makeDotfiles({ ...FIXTURE_FILES, ...LINKED, ...(opts.batFile ? { [`${PATHS.batThemes}/${opts.batFile}`]: "<plist>tm</plist>\n" } : {}) })
  for (const [rel, content] of Object.entries(opts.files ?? HOME_FILES)) {
    await mkdir(dirname(join(home, rel)), { recursive: true })
    await writeFile(join(home, rel), content)
  }
  await mkdir(join(home, ".config/opencode"), { recursive: true })
  await symlink(join(dotfiles, "home/.config/opencode/cli.json"), join(home, ".config/opencode/cli.json"))

  const stub = stubSystem({ handlers: opts.handlers })
  const lines: string[] = []
  const run = (t: Theme) => applyApps(t, { home, dotfiles, system: stub.system, log: (l) => lines.push(l) })
  const read = (rel: string) => readFile(join(home, rel), "utf8")
  return { home, dotfiles, ...stub, lines, run, read }
}

describe("app-owned Targets", () => {
  test("Derived and file Ports: every app is themed in place, keeping its other settings", async () => {
    const lotus = theme("kanagawa-lotus")
    const t = await setup({ batFile: "Kanagawa Lotus.tmTheme" })
    expect(await t.run(lotus)).toEqual([])

    const opencode = JSON.parse(await t.read(".config/opencode/cli.json"))
    expect(opencode).toEqual({ theme: { name: "kanagawa", mode: "light" }, tabs: { layout: "vertical" } })

    const settings = JSON.parse(await t.read(".claude/settings.json"))
    expect(settings).toMatchObject({ model: "opus", theme: "custom:dye", autoMode: { environment: ["x"] } })
    const claude = JSON.parse(await t.read(".claude/themes/dye.json"))
    expect(claude).toMatchObject({ name: "Kanagawa Lotus", base: "light", overrides: { text: "#545464", success: "#6f894e" } })

    const codex = await t.read(".codex/config.toml")
    expect(codex).toContain('[tui]\ntheme = "kanagawa-lotus"\nanimations = true')
    expect(codex).toContain('[projects."/Users/me/dev/a"]\ntrust_level = "trusted"')
    expect(await t.read(".codex/themes/kanagawa-lotus.tmTheme")).toBe("<plist>tm</plist>\n")

    expect(await t.read(".omp/agent/config.yml")).toBe(
      "modelRoles:\n  default: anthropic/x\nsymbolPreset: nerd\ntheme:\n  dark: dye\n  light: dye\nsetupVersion: 2\n",
    )
    expect(JSON.parse(await t.read(".omp/agent/themes/dye.json")).vars.base).toBe("#f2ecbc")

    const herdr = await t.read(".config/herdr/config.toml")
    expect(herdr).toStartWith('onboarding = false\n\n# Managed by dye: Theme kanagawa-lotus')
    expect(herdr).toContain('name = "catppuccin-latte"')
    expect(herdr).toContain('panel_bg = "#f2ecbc"')
    expect(herdr).not.toContain("# Catppuccin Mocha")
    expect(herdr).toEndWith('\n\n[keys]\nprefix = "ctrl+a"\n')
    expect(t.calls).toContainEqual({ cmd: "herdr", args: ["server", "reload-config"] })

    expect(await t.read(".config/atuin/config.toml")).toEndWith('[ai]\nenabled = true\n\n[theme]\nname = "dye"\n')
    expect(await t.read(".config/atuin/themes/dye.toml")).toContain('Base = "#545464"')

    // the writable link still points into the dotfiles, and the change there is staged
    expect((await lstat(join(t.home, ".config/opencode/cli.json"))).isSymbolicLink()).toBe(true)
    expect(git(t.dotfiles, "diff", "--cached", "--name-only").trim()).toBe("home/.config/opencode/cli.json")
  })

  test("builtin Ports are selected by name, and a second run changes nothing", async () => {
    const t = await setup()
    await t.run(theme("catppuccin-mocha"))
    expect(await t.read(".codex/config.toml")).toContain('theme = "catppuccin-mocha"')
    expect(await t.read(".omp/agent/config.yml")).toContain("theme:\n  dark: dark-catppuccin\n  light: dark-catppuccin\n")
    expect(Bun.file(join(t.home, ".omp/agent/themes/dye.json")).size).toBe(0)

    const snapshot = await Promise.all(Object.keys(HOME_FILES).map(t.read))
    await t.run(theme("catppuccin-mocha"))
    expect(await Promise.all(Object.keys(HOME_FILES).map(t.read))).toEqual(snapshot)
  })

  test("a herdr config that fails herdr's own check is not written", async () => {
    const t = await setup({
      handlers: [(cmd, args) => (cmd === "herdr" && args[0] === "config" ? { code: 1, stdout: "config: issues found", stderr: "" } : undefined)],
    })
    const warnings = await t.run(theme("catppuccin-mocha"))
    expect(warnings).toEqual([expect.stringContaining("herdr: herdr config check rejected the new config: config: issues found")])
    expect(await t.read(".config/herdr/config.toml")).toBe(HOME_FILES[".config/herdr/config.toml"] ?? "")
  })

  test("an app that isn't installed is skipped, and one broken config doesn't stop the rest", async () => {
    const files: Record<string, string> = { ...HOME_FILES, ".claude/settings.json": "{ not json" }
    delete files[".codex/config.toml"]
    const t = await setup({ files })
    const warnings = await t.run(theme("catppuccin-mocha"))

    expect(warnings).toEqual([expect.stringMatching(/^claude: /)])
    expect(await Bun.file(join(t.home, ".codex")).exists()).toBe(false)
    expect(t.lines).toContain("themed atuin")
    expect(t.lines).not.toContain("themed codex")
  })

  test("dye check notices a writable link an app replaced with a regular file", async () => {
    const t = await setup()
    expect(await checkLinks(t.home, t.dotfiles)).toEqual([])
    await rm(join(t.home, ".config/opencode/cli.json"))
    await writeFile(join(t.home, ".config/opencode/cli.json"), "{}")
    expect(await checkLinks(t.home, t.dotfiles)).toEqual([expect.stringContaining("~/.config/opencode/cli.json is no longer a link")])
  })
})
