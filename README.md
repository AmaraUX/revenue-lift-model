# Revenue Lift Model

An interactive revenue lift calculator for conversion rate optimisation calls. It
sizes the annual revenue an underperforming landing page is leaving on the table,
and is built to hold up when a sophisticated operator asks how the number was reached.

**Live:** https://amaraux.github.io/revenue-lift-model/

## What it does

Four inputs — monthly traffic, current conversion rate, average order value, and a
target conversion lift — drive three tiers of output:

1. **The headline.** Additional revenue per year, with the monthly gain, the
   additional orders per month, and the revenue the page earns today.
2. **A before/after ledger.** Traffic is identical in both columns, which is the
   persuasive core: the gain comes from the page, not from more budget.
3. **A scenario band.** The same model at 50%, 100% and 150% of the target lift.
   A single confident number reads as a sales pitch; a range reads as a model.

An optional toggle also models an AOV increase and breaks the annual gain into the
part from conversion, the part from order value, and the part that exists only
because the two compound.

### Relative, not percentage points

The target lift is **relative**. A live line under the slider always spells out what
the current setting means — *"A 25% lift takes conversion from 1.80% to 2.25%"* — so
the number can't be misread as a percentage-point change.

### Honest by construction

A collapsible "How this is calculated" section shows the formulas and states plainly
that this is a straight-line projection which assumes traffic, ad spend, seasonality
and product mix stay constant. Volunteering that limitation is what separates this
from a hype calculator. Please don't remove it.

## The model

```
currentOrders     = traffic × (currentCVR / 100)
currentMonthly    = currentOrders × AOV
currentAnnual     = currentMonthly × 12

newCVR            = currentCVR × (1 + lift / 100)
newAOV            = AOV × (1 + aovLift / 100)     [only when AOV is modelled]
newOrders         = traffic × (newCVR / 100)
newMonthly        = newOrders × newAOV
newAnnual         = newMonthly × 12

monthlyGain       = newMonthly − currentMonthly
annualGain        = newAnnual − currentAnnual
additionalOrders  = newOrders − currentOrders
```

The gain decomposes exactly: `(O + ΔO)(A + ΔA) − OA = ΔO·A + O·ΔA + ΔO·ΔA`, which is
the conversion share, the AOV share, and the compounding share respectively.

## Design notes

- Two palettes, toggled in the header. Dark is a warm near-black ledger with a brass
  accent; light is the same document printed on laid paper, with the accent dropped
  to a gold ink dark enough to hold contrast on cream. Light is not an inversion —
  every value was picked against paper.
- Every text colour clears WCAG AA in both modes (worst case 6.55 dark, 4.82 light).
- IBM Plex Sans and IBM Plex Mono, subset to Latin and inlined as data URIs. Plex Sans
  draws every digit on an identical 600-unit advance, so figures stay locked in their
  columns while a slider is dragged.
- Figures step lighter and tighter as they grow, and carry ~40 more units of weight in
  light mode, because dark-on-light reads thinner than light-on-dark.

## Build

`index.html` is committed and fully self-contained — no CDN, no network at runtime.
It opens from a `file://` URL as happily as from Pages. To rebuild after editing:

```sh
npm install
npm run build      # -> index.html
```

Source lives in `src/`:

| File | Purpose |
| --- | --- |
| `RevenueLiftCalculator.jsx` | The whole tool: model, controls, output tiers |
| `index.css` | Palette tokens for both modes, slider and figure styles |
| `fonts.css` | Generated — subset woff2 faces as data URIs |

`npm run fonts` regenerates `src/fonts.css` from the Google Fonts sources in `tools/`.
It needs `fonttools` and `brotli` (`pip install fonttools brotli`) and only has to be
re-run if the character set or the typefaces change.
