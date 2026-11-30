import { describe, expect, test } from "bun:test"
import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { FIXTURE_FILES, git, makeDotfiles, stubSystem } from "../test/fixture.ts"
import { apply, ApplyError } from "./apply.ts"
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

async function setup(files = INSTALLED, opts: Parameters<typeof stubSystem>[0] = {}) {
  const dotfiles = await makeDotfiles(files)
  const stub = stubSystem(opts)
  const lines: string[] = []
  const run = () => apply(latte, { dotfiles, catalog, system: stub.system, log: (l) => lines.push(l) })
  const read = (rel: string) => readFile(join(dotfiles, rel), "utf8")
  return { dotfiles, ...stub, lines, run, read }
}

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
    expect(await t.read(PATHS.batNix)).toContain('theme = "Catppuccin Latte";')
    expect(await t.read(PATHS.btopConf)).toContain('color_theme = "catppuccin_latte"')
    expect(await t.read(PATHS.ezaTheme)).toBe("colourful: true # latte\n")
    expect(await t.read(PATHS.current)).toBe("catppuccin-latte\n")

    // everything written is staged (flakes ignore untracked files) and nothing is committed
    expect(git(t.dotfiles, "diff", "--name-only").trim()).toBe("")
    expect(git(t.dotfiles, "diff", "--cached", "--name-only").trim().split("\n").sort()).toEqual(
      [PATHS.ghosttyDye, PATHS.dyeZsh, PATHS.nvimDye, PATHS.batNix, PATHS.btopConf, PATHS.ezaTheme, PATHS.current].sort(),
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
})
