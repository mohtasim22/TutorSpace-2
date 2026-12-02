# TutorSpace 2.0 — Design: Chalkboard

Every screen uses **Chalkboard**: a dark green board, chalk-white text, solid
blocks with no outlines, and **one yellow main action per screen**. The live
class puts video and whiteboard on one screen.

- Mockups: [design canvas](https://claude.ai/artifact/UJqjjWHzm9nxuaMH6i9gXU),
  page "D1 · Chalkboard".
- Where a mockup and a written rule disagree, **the rule wins** (see
  [`PLAN.md`](PLAN.md) §3).

## Colours

| Token | Value | Tailwind name | Used for |
|---|---|---|---|
| Board | `#0F1714` | `bg-background` | Page background |
| Band | `#131D19` | `bg-band` | Header, alternate sections |
| Surface | `#1A2721` | `bg-card` | Cards, inputs |
| Raised | `#2A3A32` | `bg-raised`, `bg-secondary` | Hover, secondary buttons, menus |
| Divider | `#2C3D35` | `border-border` | Lines |
| Input edge | `#567064` | `border-input` | Input borders |
| Text | `#F3F1E7` | `text-foreground` | Main text |
| Muted text | `#B9C7BE` | `text-muted-foreground` | Hints, labels |
| Faint text | `#8FA297` | `text-faint` | Least important text |
| Chalk yellow | `#F4D35E`, dark text `#0F1714` on it | `bg-primary` | The one main action |
| Yellow soft | `#332E17` | `bg-primary-soft` | Highlighted rows, "up next" |
| Success | `#8EE0A8` on `#1B3326` | `text-success` on `bg-success-soft` | Paid, confirmed |
| Warning | `#FFB37A` on `#3A2A1C` | `text-warning` on `bg-warning-soft` | Seat held, due soon |
| Danger (buttons) | `#F0736A` | `bg-destructive` | Cancel, delete |
| Danger (text, badges) | `#FF9A8F` on `#3A1F1C` | `text-danger` on `bg-danger-soft` | Errors |

Every text colour passes WCAG AA on the surfaces it is used on; the weakest pair
(faint text on surface) is 5.7 : 1.

## Type

- **Bricolage Grotesque** for headings and big numbers (`font-heading`;
  `h1`–`h3` use it automatically).
- **Hanken Grotesk** for everything else (`font-sans`, body 16px).
- No monospace font. Times and prices use `tabular-nums` so digits line up.

## Shape and size

- Corners: **6px** on controls (buttons, inputs, badges), **10px** on panels
  (cards).
- Cards have **no outline**: a solid surface on the board is enough.
- Every button and input is at least **44px** tall, so it is easy to tap.

## Components

| Part | Variants |
|---|---|
| Button | `default` (yellow, the main action), `secondary`, `outline`, `ghost`, `soft`, `destructive`, `link` |
| Badge | small solid blocks: `default`, `secondary`, `success`, `warning`, `destructive`, `outline` |
| Input, textarea | 44px tall (textarea taller), surface background, input-edge border |
| Field | label + control + error; errors use the danger text colour |
| Card, table, empty state | from shadcn/ui, themed with the tokens above |

**Badge for each booking state**

| State | Badge |
|---|---|
| Held (seat held, paying) | `warning` |
| Paid / Confirmed | `success` |
| Refund processing | `default` |
| Cancelled, Expired | `destructive` |
| Full (class) | `secondary` |

## Writing

- Times are written the way people say them: "6:00 pm", "Fri 13". Always shown
  in Bangladesh time (Asia/Dhaka); stored in UTC.
- Prices in taka: "৳500".
- Buttons say exactly what happens ("Book a seat", "Pay ৳500", "Cancel
  booking"). Error messages say what went wrong and how to fix it.

## Where it lives in the code

| What | File |
|---|---|
| Colour tokens, radius, base styles | `src/app/globals.css` |
| Fonts (next/font) | `src/app/layout.tsx` |
| Shared parts | `src/components/ui/` (button, badge, card, empty, field, input, label, separator, table, textarea) |
| Wordmark | `src/components/logo.tsx` |
