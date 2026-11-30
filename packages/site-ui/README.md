# @benchme/site-ui

Part of [benchme](https://github.com/orabenchmarks/benchme): the UI kit the cuj-v2 sites are built on. One layout,
skins as design tokens, components that return HTML, base CSS, bundled fonts and progressive-enhancement scripts.
`apps/stays` is the worked example; copy its `src/skin.ts`, `src/ui/` and `public/css/stays.css`.

## What a site imports and calls

```ts
import { page, pageContext, registerSiteAssets, registerChromeRoutes, registerAuthPages, type Skin } from "@benchme/site-ui";

export const mySkin: Skin = { id: "air", brand, palette, radius: "10px", type: { display: "outfit", body: "inter" }, stylesheets: ["css/air.css"], voice, nav, utility, account, footer };

registerSiteAssets(app, { publicDir });      // /assets/kit/kit.css, /assets/kit/kit.js, /assets/kit/fonts/*, /assets/<the app's own>
registerChromeRoutes(app);                   // the cookie notice and the newsletter box post here
registerAuthPages(app, { auth: doors.auth, cookie, render });   // /login /signup /verify /logout in the site's skin

const ctx = pageContext(req, { user, tools, today });           // prefix, who is signed in, consent, the WebMCP helper
reply.type("text/html").send(page(mySkin, ctx, { title: "Flights to Ostrand", kind: "results", main }));
```

- **`page(skin, ctx, { title, main, kind, chrome?, back?, flash? })`** is the whole document. `kind` is the page
  kind: the body carries it and the page's WebMCP bridge registers exactly `tools.forPage(kind)`. `chrome: "flow"`
  is the header and footer of a paid flow.
- **A skin** is data: a name and logo, eleven colours, a radius, two typefaces of the bundled eleven
  (`FONTS`), a voice, the header's and footer's links, and one stylesheet of its own. It may replace the header or
  the footer (`skin.header`, `skin.footerHtml`) with one built from the kit's parts (`logoLink`, `accountMenu`,
  `mobileMenu`, `newsletterForm` …). It never copies the kit's CSS.
- **Components** are pure functions from data to HTML; every value handed in is escaped, and a parameter that takes
  markup says so.

  | For | Functions |
  | --- | --- |
  | a page's opening and search | `hero`, `searchBar` (fields: select, text, date-range, counters) |
  | a listing | `resultCard`, `tile`, `filterRail`, `sortBar`, `appliedFilters`, `pager`, `pageOf`, `pageWindow`, `PAGE_SIZE` |
  | a detail page | `gallery`, `facts`, `reviewSummary`, `reviewList`, `score`, `stars`, `breadcrumb` |
  | a paid flow | `flowLayout`, `stepper`, `panel`, `summaryRail`, `priceBreakdown` (refuses lines that do not add up), `choiceCards`, `cardFields`, `secureLine` |
  | forms | `field`, `select`, `check`, `counter`, `fieldset`, `button` |
  | account and text pages | `accountLayout`, `articleLayout`, `authCard`, `tabs`, `definitions`, `notFound` |
  | saying things | `notice`, `emptyState`, `badge`, `chips`, `sectionHead`, `toast`, `modal`, `drawer` |
  | words and links | `money`, `date`, `dateRange`, `plural`, `list`, `href`, `query`, `assetHref`, `icon`, `registerIcons` |

## Styles and scripts

`public/css/*.css` are joined in name order into `/assets/kit/kit.css`, and `public/js/*.js` into
`/assets/kit/kit.js`. The CSS reads design tokens only (`--bg`, `--accent`, `--radius`, `--font-display` …,
`public/css/00-tokens.css`); a skin's stylesheet, loaded after it, restyles what makes the site itself.

The scripts are progressive enhancement: each dresses markup that already works with scripts off, by its
`data-ui` name.

| `data-ui` | What it adds | Without it |
| --- | --- | --- |
| `date-range` | one line and a two-month calendar over two date inputs | the two date inputs |
| `counters`, `counter` | a popover of − and + over number inputs | the number inputs |
| `live-filter` | submits a GET form on change and swaps `[data-live-region]` in place | an Apply button |
| `auto-submit` | submits a one-select form on change | a button beside it |
| `filters` | folds the filter rail on a phone | the rail open |
| `gallery` | a viewer with arrows and Escape | each photograph is a link to itself |
| `overlay` | opens a `modal` or `drawer` (`data-open="<id>"`) | stays hidden: nothing needed may live only there |
| `toast`, `cookie-notice` | a toast; the notice answered without a reload | a line of the page; a form post |
| `choices` | on every `choiceCards`: a choice's fields marked `requiredWhenChosen` are required while it is chosen, and not otherwise | no field is required; the server says what a chosen card lacks |

A site adds its own with `SiteUI.register(name, init)` in a script of its own (a seat map, a cart drawer).
"Today" for a script is the page's `data-today` (the scenario's clock), never the browser's.

## Rules a page keeps

- Nothing a page loads comes from outside the site: fonts, styles, scripts and images are the app's own files.
- Every flow works with scripts off: forms and links.
- No field a form sends is `required` unless it is always shown and always needed. A browser refuses to send a form
  with an empty required field, even one it hides or the person did not choose: the card under "another card" is
  `cardFields()` (required only while chosen, `requiredWhenChosen`), and the server reads it only when it was chosen
  and otherwise answers with the form and a plain message. `cardFields("", { required: "always" })` is for a form
  that is nothing but a card. `tools/sites-e2e` pays with a saved card and with a new one in a real browser, scripts
  on and off.
- Every list is paged; a results page shows `PAGE_SIZE` (12) at most.
- A photograph comes through `tools/fetch-images.mjs` with a manifest; the asset route never serves the manifest.
