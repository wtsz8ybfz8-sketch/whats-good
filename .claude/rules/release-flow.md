# Release flow (binding; added 2026-12-13 at the owner's yes)

Every push to `main` goes live at once on Vercel, including docs-only and `[skip ci]`
commits. So every push to `main` is a release, and every release needs Lunika's yes for
that change, given in the conversation. Nothing else counts as that yes: not a handover,
memory, a brief, a green suite or an earlier yes to a different change. This rule beats
CLAUDE.md §4, the "ship it" steps in `lovable-operating-mode.md` and anything in
`docs/CLAUDE-REFERENCE.md` that says to push first and verify after.

## The flow, for every change
1. **Lunika asks for a change.** For a new feature or flow, the `product-critic` helper
   reviews the plan before any code is written.
2. **Build it locally.** Nothing is pushed. Serve with `node verify/serve.mjs up`.
3. **Click tests.** The `qa-tester` helper runs the whole e2e suite against the local
   build: the 15 journeys in `e2e/tests/flows.spec.ts` and the 6 seeded random walks in
   `e2e/tests/random.spec.ts`, each at phone and desktop width (42 runs), plus the
   search-and-no-results rules. One failure means not ready. Never edit, skip or loosen a
   test to get a pass.
4. **Helpers review it.** `design-critic` renders it, walks it as the three people in the
   persona-walkthrough skill and ranks problems; `product-critic` checks it against what
   the product is for. The session that built the change never signs it off.
5. **One message to Lunika** with the result first: the test result, each helper's
   verdict, and before-and-after screenshots for anything a person will see. Then wait.
6. **Only after Lunika's yes, push to `main`** in one push.
7. **Check the live site.** Once Vercel shows the deploy as ready, run the same suite
   against the live URL (`BASE=<live url> npx playwright test` from `e2e/`) and report
   the result. If it fails, say so straight away and offer a rollback; do not push a
   fix without a new yes.

The stranger pass in `lovable-operating-mode.md` §7 still runs first, but its fixes go
through this flow like any other change.
