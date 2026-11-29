# Biome rules

`bun run lint` and `bun run check` run Biome’s recommended rules and the custom
GritQL rules in this directory. They check type assertions, record helpers,
object parameters, reflection, naming, and test mocks.

Use `bun run check` for validation and `bun run check:fix` to apply safe fixes.
`bun run format` applies formatting without lint fixes.
