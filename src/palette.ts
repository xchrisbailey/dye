import { readFile } from "node:fs/promises"
import { join } from "node:path"
import type { Appearance, Theme } from "./catalog.ts"
import { PATHS } from "./dotfiles.ts"
import { GHOSTTY_THEMES } from "./system.ts"

/** The colours a Theme's ghostty Port sets: its Palette. */
export type Palette = { background: string; foreground: string; cursor?: string; ansi: string[] }

/**
 * Reads the ghostty theme file behind a Theme's ghostty Port: the bundled copy
 * for a builtin, or the dotfiles copy for a file Port. A file Port that isn't
 * Installed yet has no Palette.
 */
export async function loadPalette(theme: Theme, dotfiles: string): Promise<Palette | undefined> {
  const port = theme.ports.ghostty
  const path = port.kind === "builtin" ? join(GHOSTTY_THEMES, port.name) : join(dotfiles, PATHS.ghosttyThemes, port.fileName)
  let text: string
  try {
    text = await readFile(path, "utf8")
  } catch {
    return undefined
  }
  return parseGhosttyTheme(text)
}

export function parseGhosttyTheme(text: string): Palette | undefined {
  const ansi: string[] = []
  let background: string | undefined
  let foreground: string | undefined
  let cursor: string | undefined
  for (const line of text.split("\n")) {
    const [key, value] = splitOnce(line)
    if (!key || !value) continue
    if (key === "background") background = hex(value)
    else if (key === "foreground") foreground = hex(value)
    else if (key === "cursor-color") cursor = hex(value)
    else if (key === "palette") {
      const [index, color] = splitOnce(value)
      const i = Number(index)
      if (Number.isInteger(i) && i >= 0 && i < 16 && color) ansi[i] = hex(color)
    }
  }
  if (!background || !foreground || ansi.filter(Boolean).length < 16) return undefined
  return { background, foreground, cursor, ansi }
}

/**
 * The Palette expanded into named roles, so Derived Ports can be written once
 * against these names. The names follow Catppuccin's because its ports cover
 * the most apps; for any other Theme they are just roles ("mauve" is the accent
 * from ANSI magenta, "surface0" a step from background toward foreground).
 */
export type Colors = Record<(typeof COLOR_NAMES)[number], string>

export const COLOR_NAMES = [
  "rosewater", "flamingo", "pink", "mauve", "red", "maroon", "peach", "yellow", "green", "teal", "sky", "sapphire", "blue", "lavender",
  "text", "subtext1", "subtext0", "overlay2", "overlay1", "overlay0", "surface2", "surface1", "surface0", "base", "mantle", "crust",
] as const

export function deriveColors(p: Palette, appearance: Appearance): Colors {
  const a = (i: number) => p.ansi[i] ?? p.foreground
  const bg = p.background
  const fg = p.foreground
  // steps from background toward foreground, measured from Catppuccin Mocha's
  // surface/overlay/subtext colours
  const step = (t: number) => mix(fg, bg, t)
  // mantle and crust sit beyond the background: darker for dark Themes, and a
  // touch toward the text for light ones (as Catppuccin Latte does)
  const beyond = (t: number) => (appearance === "dark" ? mix("#000000", bg, t) : mix(fg, bg, t / 4))
  const rosewater = p.cursor && p.cursor !== fg ? p.cursor : mix(a(1), fg, 0.15)
  return {
    rosewater,
    flamingo: mix(a(1), rosewater, 0.3),
    pink: a(13),
    mauve: a(5),
    red: a(1),
    maroon: a(9),
    peach: mix(a(1), a(3), 0.5),
    yellow: a(3),
    green: a(2),
    teal: a(6),
    sky: a(14),
    sapphire: mix(a(4), a(6), 0.5),
    blue: a(4),
    lavender: a(12),
    text: fg,
    subtext1: step(0.89),
    subtext0: step(0.78),
    overlay2: step(0.67),
    overlay1: step(0.55),
    overlay0: step(0.45),
    surface2: step(0.33),
    surface1: step(0.22),
    surface0: step(0.11),
    base: bg,
    mantle: beyond(0.2),
    crust: beyond(0.4),
  }
}

/** `color` blended into `base` by `amount` (0 = base, 1 = color), as #rrggbb. */
export function mix(color: string, base: string, amount: number): string {
  const c = rgb(color)
  const b = rgb(base)
  return `#${c.map((v, i) => Math.round(v * amount + (b[i] ?? 0) * (1 - amount)).toString(16).padStart(2, "0")).join("")}`
}

function rgb(color: string): number[] {
  const h = color.replace("#", "")
  return [0, 2, 4].map((i) => Number.parseInt(h.slice(i, i + 2), 16))
}

function splitOnce(text: string): [string, string] {
  const at = text.indexOf("=")
  return at < 0 ? [text.trim(), ""] : [text.slice(0, at).trim(), text.slice(at + 1).trim()]
}

function hex(value: string): string {
  return (value.startsWith("#") ? value : `#${value}`).toLowerCase()
}
