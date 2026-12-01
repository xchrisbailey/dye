import { homedir } from "node:os"
import { apply, ApplyError } from "./apply.ts"
import { applyApps, checkLinks } from "./apps.ts"
import { themeCompletions, ZSH_COMPLETION } from "./completions.ts"
import { CatalogError, findTheme, loadCatalog, type Theme } from "./catalog.ts"
import { readCurrent, resolveDotfiles } from "./dotfiles.ts"
import { reload } from "./reload.ts"
import { checkSetup } from "./setup.ts"
import type { System } from "./system.ts"

export type Context = {
  dotfiles: string
  catalog: Theme[]
  current: string | undefined
}

export type Io = {
  env: Record<string, string | undefined>
  out: (line: string) => void
  err: (line: string) => void
  /** Resolves with the picked Theme id, or undefined when dismissed. */
  openPicker: (ctx: Context) => Promise<string | undefined>
  system: System
}

const USAGE = `Usage:
  dye                  open the theme picker
  dye list             list Themes
  dye current          show the current Theme
  dye apply <theme>    switch every Target to <theme> (-y skips the Install prompt)
  dye check            check every Target is set up for dye
  dye completions zsh  print the zsh completion script

Environment:
  DYE_DOTFILES         dotfiles repo (default ~/dotfiles)`

export async function run(args: string[], io: Io): Promise<number> {
  const [command, ...rest] = args
  if (command === "-h" || command === "--help" || command === "help") {
    io.out(USAGE)
    return 0
  }

  let ctx: Context
  try {
    const dotfiles = resolveDotfiles(io.env)
    ctx = { dotfiles, catalog: loadCatalog(), current: await readCurrent(dotfiles) }
  } catch (error) {
    if (error instanceof CatalogError) {
      io.err(error.message)
      return 1
    }
    throw error
  }

  switch (command) {
    case undefined: {
      const id = await io.openPicker(ctx)
      const theme = id ? findTheme(ctx.catalog, id) : undefined
      return theme ? applyAndReload(theme, ctx, io, false) : 0
    }
    case "list":
      if (rest.includes("--complete")) {
        for (const line of themeCompletions(ctx.catalog, ctx.current)) io.out(line)
        return 0
      }
      for (const theme of ctx.catalog) {
        const mark = theme.id === ctx.current ? "*" : " "
        io.out(`${mark} ${theme.id.padEnd(24)} ${theme.name} (${theme.appearance})`)
      }
      return 0
    case "current": {
      if (!ctx.current) {
        io.err("no current Theme recorded")
        return 1
      }
      const theme = findTheme(ctx.catalog, ctx.current)
      io.out(theme ? `${theme.id}\t${theme.name}` : `${ctx.current}\t(not in the catalog)`)
      return 0
    }
    case "completions":
      if (rest[0] !== "zsh") {
        io.err("usage: dye completions zsh")
        return 2
      }
      io.out(ZSH_COMPLETION.trimEnd())
      return 0
    case "check": {
      const problems = await checkSetup(ctx.dotfiles, io.system)
      for (const p of problems) io.err(`${p.target}: ${p.message}`)
      for (const note of await checkLinks(io.env.HOME ?? homedir(), ctx.dotfiles)) io.err(`warning: ${note}`)
      if (problems.length === 0) io.out("every Target is set up")
      return problems.length === 0 ? 0 : 1
    }
    case "apply": {
      const yes = rest.some((a) => a === "-y" || a === "--yes")
      const [id, ...extra] = rest.filter((a) => a !== "-y" && a !== "--yes")
      if (!id || extra.length > 0) {
        io.err("usage: dye apply <theme> [-y]")
        return 2
      }
      const theme = findTheme(ctx.catalog, id)
      if (!theme) {
        io.err(`unknown Theme "${id}" (see dye list)`)
        return 1
      }
      return applyAndReload(theme, ctx, io, yes)
    }
    default:
      io.err(`unknown command "${command}"\n\n${USAGE}`)
      return 2
  }
}

async function applyAndReload(theme: Theme, ctx: Context, io: Io, yes: boolean): Promise<number> {
  try {
    const result = await apply(theme, {
      dotfiles: ctx.dotfiles,
      catalog: ctx.catalog,
      system: io.system,
      log: io.out,
      confirm: async (installs) => {
        io.out(`${theme.name} needs these Ports Installed:`)
        for (const install of installs) io.out(`  ${install.description}`)
        return yes || io.system.confirm("Install them and Apply?")
      },
    })
    await reload(theme, { dotfiles: ctx.dotfiles, system: io.system, log: io.out, rexImport: result.rexImport })
    await applyApps(theme, { home: io.env.HOME ?? homedir(), dotfiles: ctx.dotfiles, system: io.system, log: io.out })
  } catch (error) {
    if (!(error instanceof ApplyError)) throw error
    io.err(error.message)
    return 1
  }
  io.out(`applied ${theme.name}`)
  return 0
}
