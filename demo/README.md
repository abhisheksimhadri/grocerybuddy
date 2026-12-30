# The demo

A private claude.ai page that shows the AI's part of grocerybuddy. It isn't the product.

- `index.html`: the page and its look.
- `app.js`: asks Claude, gives it tools, and draws the results.
- `logic.js`: every sum, limit and price choice.

The page also uses two files from this repo as they are: `prompts/system-prompt.md` and `saved-results.md`. There is no second copy here.
After changing any of these files, publish the page again. Until then it shows the old version.

Publish all five to the same artifact, with these names: `index.html`, `app.js`, `logic.js`, `system-prompt.md`, `saved-results.md`.
It needs two artifact capabilities: `sample` (asks Claude) and `mcp` (Apify: `call-actor`, `get-actor-run`, `get-dataset-items`).
