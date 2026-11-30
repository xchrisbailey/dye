import { describe, expect, test } from "bun:test"
import { CatalogError, TARGETS, loadCatalog } from "./catalog.ts"
import { THEME_SOURCES } from "../themes/index.ts"

const mocha = THEME_SOURCES["catppuccin-mocha"]

function without(source: unknown, key: string): Record<string, unknown> {
  return Object.fromEntries(Object.entries(source ?? {}).filter(([k]) => k !== key))
}

describe("Theme catalog", () => {
  test("every shipped Theme has a Port for every Target", () => {
    const catalog = loadCatalog()
    expect(catalog.map((t) => t.id)).toEqual(["catppuccin-latte", "catppuccin-mocha"])
    for (const theme of catalog) expect(Object.keys(theme.ports).sort()).toEqual([...TARGETS].sort())
  })

  test("a Theme missing a Port is rejected, naming the Target", () => {
    expect(() => loadCatalog({ broken: without(mocha, "btop") })).toThrow(new CatalogError(`Theme "broken": no Port for Target "btop"`))
  })

  test("a fetched Port must be pinned to a commit and hashed", () => {
    const eza = { url: "https://raw.githubusercontent.com/catppuccin/eza/main/themes/mocha/x.yml", sha256: "0".repeat(64) }
    expect(() => loadCatalog({ unpinned: { ...without(mocha, "eza"), eza } })).toThrow(/\[eza\] "url" must be https and pinned/)

    const unhashed = { url: "https://example.com/" + "a".repeat(40) + "/x.yml" }
    expect(() => loadCatalog({ unhashed: { ...without(mocha, "eza"), eza: unhashed } })).toThrow(/\[eza\] "sha256"/)
  })

  test("a bat file Port must name the theme inside the file", () => {
    const bat = { url: "https://example.com/" + "a".repeat(40) + "/x.tmTheme", sha256: "0".repeat(64) }
    expect(() => loadCatalog({ nameless: { ...without(mocha, "bat"), bat } })).toThrow(/\[bat\] needs "name"/)
  })
})
