export type Theme = {
  id: string
  name: string
}

// the real catalog (themes/*.toml) lands with the Theme format issue
export function loadCatalog(): Theme[] {
  return []
}
