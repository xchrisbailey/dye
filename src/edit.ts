/**
 * Line-based edits to config files dye shares with the user or the app: each
 * changes only the theme part and leaves every other line as it was, which a
 * parse-and-reserialise round trip would not (comments, ordering, quoting).
 */

/** Sets `key = value` in `[table]`, adding the key or the table when missing. Other lines are untouched. */
export function setTomlKey(toml: string, table: string, key: string, value: string): string {
  const lines = toml.split("\n")
  const header = lines.findIndex((l) => l.trim() === `[${table}]`)
  if (header < 0) {
    const body = toml.replace(/\n*$/, "")
    return `${body}${body ? "\n\n" : ""}[${table}]\n${key} = ${value}\n`
  }
  let end = lines.findIndex((l, i) => i > header && /^\s*\[/.test(l))
  if (end < 0) end = lines.length
  const keyLine = lines.findIndex((l, i) => i > header && i < end && new RegExp(`^\\s*${key}\\s*=`).test(l))
  if (keyLine >= 0) lines[keyLine] = `${key} = ${value}`
  else lines.splice(header + 1, 0, `${key} = ${value}`)
  return lines.join("\n")
}

/**
 * Replaces `[table]` and its `[table.*]` subtables (with comments directly
 * above them) by `block`; appends the block when the table is missing.
 */
export function replaceTomlTables(toml: string, table: string, block: string): string {
  const lines = toml.split("\n")
  const isOurs = (l: string) => l.trim() === `[${table}]` || l.trim().startsWith(`[${table}.`)
  const start = lines.findIndex(isOurs)
  if (start < 0) {
    const body = toml.replace(/\n*$/, "")
    return `${body}${body ? "\n\n" : ""}${block}\n`
  }
  let from = start
  while (from > 0 && /^\s*#/.test(lines[from - 1] ?? "")) from--
  let to = start + 1
  for (; to < lines.length; to++) {
    const l = lines[to] ?? ""
    if (/^\s*\[/.test(l) && !isOurs(l)) break
  }
  // keep the comments and blank lines that introduce the next table
  while (to > start + 1 && /^\s*(#.*)?$/.test(lines[to - 1] ?? "")) to--
  return [...lines.slice(0, from), block, ...lines.slice(to)].join("\n")
}

/** Replaces a top-level YAML mapping `key:` and its indented lines; appends it when missing. */
export function setYamlBlock(yaml: string, key: string, entries: string[]): string {
  const lines = yaml.split("\n")
  const start = lines.findIndex((l) => new RegExp(`^${key}:`).test(l))
  const block = [`${key}:`, ...entries.map((e) => `  ${e}`)]
  if (start < 0) {
    const body = yaml.replace(/\n*$/, "")
    return `${body}${body ? "\n" : ""}${block.join("\n")}\n`
  }
  let end = start + 1
  while (end < lines.length && /^\s+\S/.test(lines[end] ?? "")) end++
  return [...lines.slice(0, start), ...block, ...lines.slice(end)].join("\n")
}

/**
 * Replaces the mapping at `path` (e.g. ["theme", "colors"]) inside a YAML
 * document with `lines`, indented to its depth; other keys around it stay.
 * Missing parents are created.
 */
export function setYamlPath(yaml: string, path: string[], lines: string[]): string {
  const doc = yaml.split("\n")
  let from = 0
  let to = doc.length
  for (const [depth, key] of path.entries()) {
    const indent = "  ".repeat(depth)
    const at = doc.findIndex((l, i) => i >= from && i < to && l === `${indent}${key}:`)
    if (at < 0) {
      const missing = path.slice(depth).map((k, i) => `${"  ".repeat(depth + i)}${k}:`)
      const block = [...missing, ...lines.map((l) => `${"  ".repeat(path.length)}${l}`)]
      doc.splice(depth === 0 ? trimEnd(doc) : from, 0, ...block)
      return doc.join("\n")
    }
    from = at + 1
    to = from
    while (to < doc.length && (indentOf(doc[to] ?? "") > depth * 2 || (doc[to] ?? "").trim() === "") && !endsBlock(doc, to, depth)) to++
  }
  doc.splice(from, to - from, ...lines.map((l) => `${"  ".repeat(path.length)}${l}`))
  return doc.join("\n")
}

function indentOf(line: string): number {
  return line.length - line.trimStart().length
}

// a blank line ends the block when the next non-blank line is back at or above its depth
function endsBlock(doc: string[], i: number, depth: number): boolean {
  if ((doc[i] ?? "").trim() !== "") return false
  const next = doc.slice(i).find((l) => l.trim() !== "")
  return next === undefined || indentOf(next) <= depth * 2
}

function trimEnd(doc: string[]): number {
  let end = doc.length
  while (end > 0 && (doc[end - 1] ?? "").trim() === "") end--
  return end
}
