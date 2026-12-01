declare module "*.toml" {
  const value: Record<string, unknown>
  export default value
}

declare module "*.yml" {
  const value: string
  export default value
}
