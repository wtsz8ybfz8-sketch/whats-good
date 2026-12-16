---
name: lovable-build-kit
description: Lovable-style way to build or restyle any website or app screen for Lunika fast and finished; load before any UI build, redesign or new site.
---

# Lovable build kit

Lovable runs on Claude. Its speed and finish come from four habits, copied here:
a fixed stack, design tokens before pages, components before hand-written UI, and a
run-look-fix loop before anything is shown. Follow them in order.

## 0. Read the project first
- Read the repo's CLAUDE.md and `.claude/rules/`. Where they differ from this skill, the
  repo wins (for What's Good: vanilla TS, `release-flow.md`, tokens in `src/prototype.css`).
- Never push to `main` or any branch that deploys live without Lunika's yes for that change.
  Work on a branch; its Vercel preview link is the "live preview".

## 1. Stack (new projects only; never switch an existing one without a yes)
Vite + React + TypeScript + Tailwind v4 + shadcn/ui + lucide-react. One component per file,
small files. Add packages with `npm install`, never by hand-editing package.json.

## 2. Tokens before pages
- Before building any screen, set or check the design tokens: colours (light and dark),
  type families and scale, radius, spacing, shadow. In React projects: `src/index.css`.
  In What's Good: `:root` in `src/prototype.css`; shadcn names map to them in
  `design/shadcn/tokens.css`.
- Components use tokens only. Never raw hex or `text-white`/`bg-black` in components.
- A new look is a new set of token values or a variant, not one-off overrides.
- A theme from tweakcn.com is pasted as token values, then checked for contrast.

## 3. Components before hand-written UI
- Search the shadcn MCP (`shadcn` in `.mcp.json`) and its registries for a block or
  component that fits before writing one. Example: "find a pricing section in @aceternity".
- React projects: install it with the MCP and restyle through tokens.
- Vanilla projects (What's Good): pull it into `design/shadcn/` as reference, then rebuild
  its structure, spacing and states in the project's own code and tokens.
- Load the frontend-design skill before any visual work.

## 4. Run, look, fix, then show
Loop in one pass until the screen is full and working; a thin screen is mid-loop, not done.
1. `npm run build` with no type errors.
2. Open the page with the Playwright MCP at 390x844 and 1280x800. Click every control,
   read the console, screenshot. Fix and repeat.
3. Put the screenshots beside a live reference product named in the brief (for What's
   Good: Beli, Mapstr, Corner, Google Maps lists) and fix what falls short.
4. Run the repo's own suite and the build-review-gate skill before calling anything ready.
5. Push the branch and share the preview link with before-and-after screenshots.

## 5. Copy and images
- Real content only: no lorem ipsum, invented reviews or made-up facts.
- Claude Code can't generate images. Use the project's own photos or properly licensed
  free stock, with credit where required.

## 6. Report
Lead with the preview link and what changed. Say which checks ran and what would have
failed. Say what wasn't checked.
