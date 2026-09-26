# Biome rules

`bun run lint` and `bun run check` run Biome's recommended rules and all 13
GritQL rules from Graneri's Biome setup. This includes the `isRecord`/`asRecord`,
generic unknown record, inline import, and Vitest mock rules. The Vitest rules
remain active even though Jevon currently tests with Bun.

Use `bun run check` for validation and `bun run check:fix` to apply safe fixes.
`bun run format` applies formatting without lint fixes.
