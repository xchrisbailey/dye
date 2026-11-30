import { loadCatalog, type Theme } from "./catalog.ts"
import { resolveDotfiles } from "./dotfiles.ts"

export type Context = {
  dotfiles: string
  catalog: Theme[]
}

export type Io = {
  env: Record<string, string | undefined>
  out: (line: string) => void
  err: (line: string) => void
  openPicker: (ctx: Context) => Promise<number>
}

const USAGE = `Usage:
  dye                  open the theme picker
  dye list             list Themes
  dye current          show the current Theme
  dye apply <theme>    switch every Target to <theme>

Environment:
  DYE_DOTFILES         dotfiles repo (default ~/dotfiles)`

export async function run(args: string[], io: Io): Promise<number> {
  const [command, ...rest] = args
  const ctx: Context = { dotfiles: resolveDotfiles(io.env), catalog: loadCatalog() }

  switch (command) {
    case undefined:
      return io.openPicker(ctx)
    case "-h":
    case "--help":
    case "help":
      io.out(USAGE)
      return 0
    case "list":
      if (ctx.catalog.length === 0) io.err("no Themes in the catalog")
      for (const theme of ctx.catalog) io.out(`${theme.id}\t${theme.name}`)
      return 0
    case "current":
      io.err("no current Theme recorded")
      return 1
    case "apply": {
      const [id, ...extra] = rest
      if (!id || extra.length > 0) {
        io.err("usage: dye apply <theme>")
        return 2
      }
      if (!ctx.catalog.some((theme) => theme.id === id)) {
        io.err(`unknown Theme "${id}" (see dye list)`)
        return 1
      }
      io.err("apply is not implemented yet")
      return 1
    }
    default:
      io.err(`unknown command "${command}"\n\n${USAGE}`)
      return 2
  }
}
