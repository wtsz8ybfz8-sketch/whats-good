# shadcn sandbox

What's Good is vanilla TypeScript (`src/prototype.ts`), not React, so shadcn/ui React
components can't render in the app as they are. This folder is where the shadcn MCP server
and `npx shadcn add` put components and blocks (see `components.json`). It sits outside
`src`, so nothing here is type-checked by `npm run lint` or bundled by `npm run build`.

Use it as a reference shelf: pull a block, read its structure, spacing and states, then
rebuild it in `src/prototype.ts` + `src/prototype.css` with the site's tokens.
`tokens.css` maps shadcn's names (`--primary`, `--muted-foreground`, ...) onto ours.

If the React rebuild goes ahead, change the aliases in `components.json` to `src/components`
and these become live components.
