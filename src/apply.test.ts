import { describe, expect, test } from "bun:test"
import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { FIXTURE_FILES, git, makeDotfiles, rexDefaults, stubSystem } from "../test/fixture.ts"
import { apply, ApplyError, type Install } from "./apply.ts"
import { findTheme, loadCatalog, type Theme } from "./catalog.ts"
import { PATHS } from "./dotfiles.ts"

const catalog = loadCatalog()
const latte = theme("catppuccin-latte")

function theme(id: string): Theme {
  const found = findTheme(catalog, id)
  if (!found) throw new Error(`no Theme ${id}`)
  return found
}

// Ports Installed in the dotfiles already, so these tests exercise Apply alone
const INSTALLED = {
  ...FIXTURE_FILES,
  [`${PATHS.ezaThemes}/catppuccin-latte-blue.yml`]: "colourful: true # latte\n",
  [`${PATHS.btopThemes}/catppuccin_latte.theme`]: 'theme[main_bg]="#eff1f5"\n',
}

async function setup(files = INSTALLED, opts: Parameters<typeof stubSystem>[0] & { theme?: Theme; accept?: boolean } = {}) {
  const dotfiles = await makeDotfiles(files)
  const stub = stubSystem(opts)
  const lines: string[] = []
  const asked: Install[][] = []
  const run = () =>
    apply(opts.theme ?? latte, {
      dotfiles,
      catalog,
      system: stub.system,
      log: (l) => lines.push(l),
      confirm: async (installs) => {
        asked.push(installs)
        return opts.accept ?? true
      },
    })
  const read = (rel: string) => readFile(join(dotfiles, rel), "utf8")
  const exists = (rel: string) => Bun.file(join(dotfiles, rel)).exists()
  return { dotfiles, ...stub, lines, asked, run, read, exists }
}

const sha = (body: string) => new Bun.CryptoHasher("sha256").update(body).digest("hex")
const PIN = "a".repeat(40)
const EZA = { url: `https://example.com/eza/${PIN}/latte.yml`, body: "colourful: true # fetched latte\n" }
const BTOP = { url: `https://example.com/btop/${PIN}/latte_x.theme`, body: 'theme[main_bg]="#eff1f5"\n' }

/** Latte with its fetched Ports pointed at stub URLs, plus a plugin dye.lua doesn't list yet. */
const fetchedLatte: Theme = {
  ...latte,
  ports: {
    ...latte.ports,
    eza: { kind: "file", fileName: "latte.yml", source: { kind: "url", url: EZA.url, sha256: sha(EZA.body) } },
    btop: { kind: "file", fileName: "latte_x.theme", source: { kind: "url", url: BTOP.url, sha256: sha(BTOP.body) } },
    vivid: { kind: "file", fileName: "latte-x.yml", source: { kind: "bundled", path: "vivid/latte-x.yml", content: "colors: {}\n" } },
    nvim: { kind: "nvim", repo: "rebelot/kanagawa.nvim", colorscheme: "kanagawa-lotus" },
  },
}
const FETCHABLE = { [EZA.url]: EZA.body, [BTOP.url]: BTOP.body }

describe("Apply", () => {
  test("writes every Target's file, stages it, and rebuilds", async () => {
    const t = await setup()
    await t.run()

    expect(await t.read(PATHS.ghosttyDye)).toContain("theme = Catppuccin Latte\n")
    expect(await t.read(PATHS.dyeZsh)).toContain("bg:#eff1f5")
    expect(await t.read(PATHS.dyeZsh)).toContain("vivid generate catppuccin-latte")
    const lua = await t.read(PATHS.nvimDye)
    expect(lua).toContain('vim.cmd.colorscheme("catppuccin-latte")')
    expect(lua).toContain('require("catppuccin").setup(opts)')
    expect(lua).toContain('vim.o.background = "light"\n\t\t\tvim.cmd.colorscheme("catppuccin-latte")')
    expect(await t.read(PATHS.batNix)).toContain('theme = "Catppuccin Latte";')
    expect(await t.read(PATHS.btopConf)).toContain('color_theme = "catppuccin_latte"')
    expect(await t.read(PATHS.ezaTheme)).toBe("colourful: true # latte\n")
    expect(await t.read(PATHS.current)).toBe("catppuccin-latte\n")
    expect(await t.read(PATHS.dyeZsh)).toContain('export BAT_THEME="Catppuccin Latte"')

    // derived from the Latte Palette, with the settings around the colours kept
    const ghDash = await t.read(PATHS.ghDash)
    expect(ghDash).toStartWith('keybindings: {}\ntheme:\n  colors:\n    text:\n      primary: "#4c4f69"\n')
    expect(ghDash).toEndWith('  ui:\n    sectionsShowCount: true\npager:\n  diff: "delta"\n')
    const bottom = await t.read(PATHS.bottom)
    expect(bottom).toStartWith('[flags]\nrate = "1s"\n\n# theming\n\n# Managed by dye: Theme catppuccin-latte')
    expect(bottom).toContain('text_color = "#4c4f69"')
    expect(bottom).toEndWith('"\n\n[[row]]\nratio = 30\n')

    // everything written is staged (flakes ignore untracked files) and nothing is committed
    expect(git(t.dotfiles, "diff", "--name-only").trim()).toBe("")
    expect(git(t.dotfiles, "diff", "--cached", "--name-only").trim().split("\n").sort()).toEqual(
      [PATHS.ghosttyDye, PATHS.dyeZsh, PATHS.nvimDye, PATHS.batNix, PATHS.btopConf, PATHS.ezaTheme, PATHS.ghDash, PATHS.bottom, PATHS.current].sort(),
    )
    expect(git(t.dotfiles, "rev-list", "--count", "HEAD").trim()).toBe("1")

    const validate = t.calls.find((c) => c.args[0] === "+validate-config")
    expect(validate?.args[1]).toBe(`--config-file=${join(t.dotfiles, PATHS.ghosttyDye)}`)
    expect(t.calls.at(-1)).toEqual({ cmd: "sudo", args: ["darwin-rebuild", "switch", "--flake", t.dotfiles] })
  })

  test("a failed rebuild restores every file and unstages it", async () => {
    const t = await setup(INSTALLED, { rebuild: 1 })
    await expect(t.run()).rejects.toThrow(new ApplyError("darwin-rebuild failed (exit 1)"))

    expect(git(t.dotfiles, "status", "--porcelain").trim()).toBe("")
    for (const [rel, content] of Object.entries(INSTALLED)) expect(await t.read(rel)).toBe(content)
    expect(t.lines).toContain("restored the dotfiles to how they were before this Apply")
  })

  test("an invalid ghostty theme stops before the rebuild", async () => {
    const t = await setup(INSTALLED, {
      handlers: [(_, args) => (args[0] === "+validate-config" ? { code: 1, stdout: "", stderr: 'theme "x" not found' } : undefined)],
    })
    await expect(t.run()).rejects.toThrow(/ghostty rejected dye.conf: theme "x" not found/)
    expect(t.calls.some((c) => c.cmd === "sudo")).toBe(false)
    expect(git(t.dotfiles, "status", "--porcelain").trim()).toBe("")
  })

  test("refuses when a Target isn't set up, writing nothing", async () => {
    const files = { ...INSTALLED, "home/.config/btop/btop.conf": "theme_background = True\n" }
    const t = await setup(files)
    await expect(t.run()).rejects.toThrow(/btop: .* needs exactly one color_theme line/)
    expect(git(t.dotfiles, "status", "--porcelain").trim()).toBe("")
    expect(t.calls.some((c) => c.cmd === "sudo")).toBe(false)
  })

  test("applying the current Theme again changes nothing and skips the rebuild", async () => {
    const t = await setup()
    await t.run()
    git(t.dotfiles, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "latte")
    const rebuilds = t.calls.filter((c) => c.cmd === "sudo").length
    await t.run()
    expect(t.calls.filter((c) => c.cmd === "sudo").length).toBe(rebuilds)
    expect(t.lines.at(-1)).toBe("already on Catppuccin Latte")
  })

  test("Installs missing Ports after one confirmation, and stages them", async () => {
    const t = await setup(FIXTURE_FILES, { theme: fetchedLatte, files: FETCHABLE })
    await t.run()

    expect(t.asked).toHaveLength(1)
    expect(t.asked[0]?.map((i) => i.target)).toEqual(["eza", "btop", "vivid", "nvim"])
    expect(await t.read(`${PATHS.ezaThemes}/latte.yml`)).toBe(EZA.body)
    expect(await t.read(PATHS.ezaTheme)).toBe(EZA.body)
    expect(await t.read(`${PATHS.btopThemes}/latte_x.theme`)).toBe(BTOP.body)
    expect(await t.read(PATHS.btopConf)).toContain('color_theme = "latte_x"')
    expect(await t.read(`${PATHS.vividThemes}/latte-x.yml`)).toBe("colors: {}\n")
    expect(await t.read(PATHS.dyeZsh)).toContain("vivid generate ~/.config/vivid/themes/latte-x.yml")

    // the new plugin is active and the one already listed stays, lazily
    const lua = await t.read(PATHS.nvimDye)
    expect(lua).toContain('"rebelot/kanagawa.nvim",\n\t\tlazy = false')
    expect(lua).toContain('"catppuccin/nvim",\n\t\tname = "catppuccin",\n\t\tlazy = true')

    const staged = git(t.dotfiles, "diff", "--cached", "--name-only")
    expect(staged).toContain(`${PATHS.ezaThemes}/latte.yml`)
    expect(staged).toContain(`${PATHS.btopThemes}/latte_x.theme`)
  })

  test("a bat file Port is selected by its theme name, not its file name", async () => {
    const t = await setup(FIXTURE_FILES, {
      theme: { ...fetchedLatte, ports: { ...fetchedLatte.ports, bat: { kind: "file", fileName: "Latte X.tmTheme", name: "Latte X", source: { kind: "bundled", path: "bat/Latte X.tmTheme", content: "<plist/>" } } } },
      files: FETCHABLE,
    })
    await t.run()
    expect(await t.read(PATHS.batNix)).toContain('theme = "Latte X";')
    expect(await t.read(`${PATHS.batThemes}/Latte X.tmTheme`)).toBe("<plist/>")
  })

  test("a Theme Rex hasn't imported is listed as an Install", async () => {
    const t = await setup(INSTALLED, { handlers: [(cmd) => (cmd === "defaults" ? { code: 0, stdout: rexDefaults([]), stderr: "" } : undefined)] })
    const result = await t.run()
    expect(t.asked[0]?.map((i) => i.target)).toEqual(["rex"])
    expect(result.rexImport).toBe(true)
  })

  test("declining the Install prompt changes and fetches nothing", async () => {
    const t = await setup(FIXTURE_FILES, { theme: fetchedLatte, files: FETCHABLE, accept: false })
    await expect(t.run()).rejects.toThrow("cancelled; nothing was changed")
    expect(t.fetched).toEqual([])
    expect(git(t.dotfiles, "status", "--porcelain").trim()).toBe("")
  })

  test("a fetched Port whose hash doesn't match is refused before writing", async () => {
    const t = await setup(FIXTURE_FILES, { theme: fetchedLatte, files: { ...FETCHABLE, [BTOP.url]: "tampered" } })
    await expect(t.run()).rejects.toThrow(/latte_x.theme has sha256 .*, expected/)
    expect(git(t.dotfiles, "status", "--porcelain").trim()).toBe("")
  })

  test("a failed rebuild removes the Ports this Apply Installed", async () => {
    const t = await setup(FIXTURE_FILES, { theme: fetchedLatte, files: FETCHABLE, rebuild: 1 })
    await expect(t.run()).rejects.toThrow("darwin-rebuild failed")
    expect(await t.exists(`${PATHS.ezaThemes}/latte.yml`)).toBe(false)
    expect(await t.exists(`${PATHS.btopThemes}/latte_x.theme`)).toBe(false)
    expect(git(t.dotfiles, "status", "--porcelain").trim()).toBe("")
  })
})
