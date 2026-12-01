import { readFile } from "node:fs/promises"
import { join } from "node:path"
import type { TargetId } from "./catalog.ts"
import { isMissing, PATHS } from "./dotfiles.ts"
import { findRexApp, firstLine, rexDo } from "./rex.ts"
import { GHOSTTY_BIN, type System } from "./system.ts"

export const MARKER = "Managed by dye"

export type Problem = { target: TargetId; message: string }

/** Matches the single bat theme value dye edits in programs.nix. */
export const BAT_THEME = /^(\s*theme\s*=\s*)"[^"]*";/gm
/** Matches the single color_theme line dye edits in btop.conf. */
export const BTOP_THEME = /^(color_theme\s*=\s*)"[^"]*"/gm

/**
 * Checks every Target is wired up for dye before an Apply touches anything.
 * Returns one Problem per misconfigured Target; an empty list means ready.
 */
export async function checkSetup(dotfiles: string, system: System): Promise<Problem[]> {
  const read = async (rel: string) => {
    try {
      return await readFile(join(dotfiles, rel), "utf8")
    } catch (error) {
      if (isMissing(error)) return undefined
      throw error
    }
  }
  const problems: Problem[] = []
  const owned = async (target: TargetId, rel: string) => {
    const text = await read(rel)
    if (text === undefined) problems.push({ target, message: `${rel} is missing` })
    else if (!text.slice(0, 200).includes(MARKER)) problems.push({ target, message: `${rel} does not start with the "${MARKER}" marker` })
  }

  await owned("ghostty", PATHS.ghosttyDye)
  const ghostty = await read(PATHS.ghosttyConfig)
  if (!ghostty || !/^config-file\s*=\s*\??~\/\.config\/ghostty\/dye\.conf\s*$/m.test(ghostty)) {
    problems.push({ target: "ghostty", message: `${PATHS.ghosttyConfig} must include "config-file = ~/.config/ghostty/dye.conf"` })
  }
  if ((await system.exec(GHOSTTY_BIN, ["--version"])).code !== 0) {
    problems.push({ target: "ghostty", message: `ghostty CLI not found at ${GHOSTTY_BIN}` })
  }

  await owned("nvim", PATHS.nvimDye)

  await owned("fzf", PATHS.dyeZsh)
  const zshrc = await read("home/.zshrc")
  if (!zshrc?.includes(".config/dye/dye.zsh")) problems.push({ target: "fzf", message: "home/.zshrc does not load ~/.config/dye/dye.zsh" })

  const nix = await read(PATHS.batNix)
  const batMatches = nix?.match(BAT_THEME)?.length ?? 0
  if (!nix?.includes("programs.bat") || batMatches !== 1) {
    problems.push({ target: "bat", message: `${PATHS.batNix} needs exactly one \`theme = "…";\` under programs.bat (found ${batMatches})` })
  }

  const btop = await read(PATHS.btopConf)
  const btopMatches = btop?.match(BTOP_THEME)?.length ?? 0
  if (btopMatches !== 1) problems.push({ target: "btop", message: `${PATHS.btopConf} needs exactly one color_theme line (found ${btopMatches})` })

  const ghDash = await read(PATHS.ghDash)
  if (!ghDash || !/^theme:\s*$/m.test(ghDash)) problems.push({ target: "gh-dash", message: `${PATHS.ghDash} needs a top-level theme: block` })
  const bottom = await read(PATHS.bottom)
  if (!bottom || !/^\[colors\]\s*$/m.test(bottom)) problems.push({ target: "bottom", message: `${PATHS.bottom} needs a [colors] table` })

  const rex = await findRexApp(system)
  if ("error" in rex) {
    problems.push({ target: "rex", message: rex.error })
  } else {
    // update.status is a harmless read-only client action; Rex only answers it with Remote Control on
    const probe = await rexDo(system, rex.id, "client.update.status")
    if (probe.code !== 0) {
      problems.push({ target: "rex", message: `Rex refused a client action; turn on Remote Control in Rex settings (${firstLine(probe.stderr)})` })
    }
  }

  return problems
}
