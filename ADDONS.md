# Add-ons

Optional extras live in `addons/<name>/` (or the folder in `ADDONS_DIR`). The folder is gitignored, so an add-on can be its own repo. Add-ons run with full server access: only install ones you trust.

## Contract (API 1)

`addons/<name>/addon.js` default-exports:

| field | meaning |
|---|---|
| `api` | must be `1` |
| `scripts`, `styles` | file names in the add-on folder, injected into the page |
| `appliesTo(user, {isOwner})` | who gets it; if left out, only the `DEV_USERNAME` account |
| `chatNote(user)` | text added to the chat system prompt |

In the browser, add-on scripts use only `window.Mavie`:

- `Mavie.api`
- `Mavie.setDizzyLines({dizzy, queasy, sick, better})`
- `Mavie.art` (her SVG element, for extra `<g class="ex ...">` layers)
- `Mavie.addFace(name)`, then `Mavie.react(name, ms)`
- `Mavie.artPoint(event)` (pointer position in artwork coordinates)
- `Mavie.onGrab(fn)`: return `{move()}` to take over a press, or nothing

Styles may target `#fab[data-mood=...]`, `.fabface` and the artwork layer classes.

## Rules for changing the app

Add to the contract freely. Do not rename or remove anything above without raising the API number in `addons-loader.js` and `window.Mavie`. Run `npm test` after changes.
