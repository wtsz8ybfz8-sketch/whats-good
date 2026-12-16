# whats-good — core instructions (always loaded)

This is the short core. The full rulebook, with every law's history and the § numbers
that code comments and CI cite, is **`docs/CLAUDE-REFERENCE.md`**. Read the section you
need before touching that area (e.g. §6 before running checks, §7 before any visual
change, §13 before claiming anything is verified). It was split out on 2026-12-08 because
the full 72 KB file was being loaded into every session, including ones that never touch
this repo. Nothing in it was repealed: the reference file is still binding.

The latest request in the live conversation beats this file and every handover.
`.claude/rules/` (release-flow, product-principles, coding-principles, lovable-operating-mode)
still auto-load and still bind. `release-flow.md` beats every other rule here on when to push.

## First action every session
The stranger pass (`.claude/rules/lovable-operating-mode.md` §7): open the app at 390×844
like a stranger and fix the worst visible thing before any other work. The fix goes
live only through the release flow (`.claude/rules/release-flow.md`): tests, helper
reviews, one message to Lunika, and their yes before any push to `main`.

## What the codebase is (§0, §9)
No React. The app is `src/prototype.ts` (vanilla TS) rendering into `index.html`, styled
by `src/prototype.css` (tokens on `:root`). Vite 6, no framework, no test runner: the
`verify/` harness is the test suite. `src/locale.ts` is the only module allowed to format
a number, date or distance. React/Tailwind deps in `package.json` are unused dead weight.

## The laws (one line each; full text in the reference)
- **§1 Product:** an elevated, human alternative to Google Maps. Keep the real utility AND add a truthful decision layer.
- **§2 Fast mode:** one diagnosis, one focused change, the cheapest check that can detect it. Don't widen scope.
- **§2A Benchmark law:** every UI/UX decision cites a current primary source read this session (Apple HIG, WCAG 2.2, Core Web Vitals, Google Maps/Infatuation/Resy teardown). No gate, no code.
- **§2B Reality law:** every control, badge, count and claim is backed by a real field and changes the result. Otherwise relabel or remove it.
- **§2C Honesty:** never claim a push, test, build or edit you didn't run this session; show the evidence. Committed ≠ pushed ≠ deployed ≠ working.
- **§3 Hard stop:** renderer hangs, a tool fails twice, or a usage warning appears → save code, write `HANDOVER.md` (§10 contract), stop.
- **§4 Git:** work on `main`, no feature branches left behind. Every push to `origin main` is a release that goes live at once and needs Lunika's yes first (`release-flow.md`). Never delete `.git/*.lock`.
- **§5 Journey:** judge changes on orient → intent → choose → trust → explore → act → recover. Name the stage you moved.
- **§6 Validation ladder:** esbuild parse → `npm run lint` → `npm run build` → 390×844 browser → `delivery-check`. Only the last rung permits "live". Use `node verify/serve.mjs up/down`, `NO_PROXY='*'`, never `playwright install`. A red CI step hides everything after it.
- **§7 Design:** editorial, quiet, one accent; tokens only, no hardcoded hex; cream and decorative gradients are retired; dark mode is declared three times and all three must agree.
- **§8 Venue pages:** thesis, evidenced vibe, truthful utility block, real signature dish or menu link, one distinctive detail, one clear action. Never invent a fact.
- **§11 UX:** 44pt hit targets via invisible boxes, one horizontal rail max, mobile-first, contrast measured.
- **§12 Traps:** fixed overlays are direct children of `<body>`; no `100vh`; keep `viewport-fit=cover`; no service worker; `html` background always painted. Read §12 before layout work.
- **§13 Reporting:** "verified" must name the check that produced it and what would have been red. §13.2 lists the rules no machine enforces.
- **§14 Skills:** `inspect`, `qa-gate` and `judge` before any done/ship claim; design skills only under the `creative-director` gate.

## Build kit (added 2026-12-16)
Load the `lovable-build-kit` skill (`.claude/skills/lovable-build-kit/`) before any build,
redesign or new look. `.mcp.json` names two MCP servers every session gets from this repo:
`shadcn` (search shadcn/ui and third-party registries, configured in `components.json`) and
`playwright` (open the page, click, read the console, screenshot at 390 and 1280 wide).
The app is not React, so shadcn components land in `design/shadcn/` as a reference shelf
and are rebuilt in `src/` with the site's tokens; `design/shadcn/tokens.css` maps the names.
Fast loop, every session: `node verify/serve.mjs up` once, then `node verify/preview.mjs /`
after each edit (phone and desktop shots, console, failed requests, about 2 s). With no browser
in the session, run the same loop in a Vercel Sandbox via `bash verify/sandbox-up.sh` (skill
step 4.3). On a Mac, the Claude desktop app's Browser pane does this from `.claude/launch.json`.
Never push to see an edit; push once per finished change. The release flow is unchanged.
