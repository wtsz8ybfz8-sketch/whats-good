---
name: search-and-no-results
description: Check What's Good's search, moods, filters and empty states against Baymard-style patterns, so no combination ever lands a person on a blank screen. Use when search, moods, filters, cards, lists or the shared-list view change, and inside the persona walkthrough. Read-only.
---

# Search, filters and no-results

Baymard's research finds about half of large ecommerce sites handle a no-results page badly, and that search tips alone do not help. A good no-results page offers a way on: related categories, other searches, popular picks. The same applies to places.

## Rules to check (pass or fail each, at 390x844 and 1440x900)

**Zero matches**
1. Any search, mood or filter combination that matches nothing shows a message, never a blank list or a grey grid.
2. The message names what was asked: the words typed, the mood and the city.
3. It gives one-tap ways on: clear the search, drop the mood, and two or three nearby moods or popular places that do have results.
4. Test the combinations, not only single inputs: search then mood, mood then search, search plus spend, a hotel name plus a mood.

**Results**
5. The number of results, or a clear sign there are more, is visible.
6. Places with photos rank above places without, all else equal.
7. A card with no photo leads with its reason or a strong detail, not a grey box.
8. Missing hours or price read as "not listed", never as blank space or a wrong value.

**Filters and moods**
9. Every active filter and mood shows as on, and each can be undone in one tap.
10. Changing a filter keeps the search words.
11. Back from a place returns to the same results, filters and scroll position.

**Shared list**
12. Each place on a shared list shows a photo or a reason, so the friend knows why it is there.
13. An empty list says what to do next, not just that it is empty.

## How to check
- Use the existing Playwright set-up in e2e/ against a preview or local build. Never push to main to test.
- For rules 1 to 4, also run the seeded random walks in `e2e/tests/random.spec.ts` and record the seed of any blank state.
- Read-only: report, do not fix. Never loosen a test to make it pass.

## Report
One line per rule: pass or fail, phone and desktop, with a screenshot path for each fail. Then the failed rules in order of who they hurt most. No scores.
