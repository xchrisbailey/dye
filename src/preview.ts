import { readFile } from "node:fs/promises"
import { join } from "node:path"
import type { Theme } from "./catalog.ts"
import { PATHS } from "./dotfiles.ts"
import { GHOSTTY_THEMES } from "./system.ts"

/** The colours a Theme's ghostty Port sets, used to draw its preview. */
export type Palette = { background: string; foreground: string; ansi: string[] }

/**
 * Reads the ghostty theme file behind a Theme's ghostty Port: the bundled copy
 * for a builtin, or the dotfiles copy for a file Port. A file Port that isn't
 * Installed yet has no preview.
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
  for (const line of text.split("\n")) {
    const [key, value] = splitOnce(line)
    if (!key || !value) continue
    if (key === "background") background = hex(value)
    else if (key === "foreground") foreground = hex(value)
    else if (key === "palette") {
      const [index, color] = splitOnce(value)
      const i = Number(index)
      if (Number.isInteger(i) && i >= 0 && i < 16 && color) ansi[i] = hex(color)
    }
  }
  if (!background || !foreground || ansi.filter(Boolean).length < 16) return undefined
  return { background, foreground, ansi }
}

function splitOnce(text: string): [string, string] {
  const at = text.indexOf("=")
  return at < 0 ? [text.trim(), ""] : [text.slice(0, at).trim(), text.slice(at + 1).trim()]
}

function hex(value: string): string {
  return value.startsWith("#") ? value : `#${value}`
}
