# Navigation map

This is how the app follows `docs/navigation-standard.md`. Read both before changing any
navigation, tab row, menu, or page header.

## Two sides: CRM and Fundraising (Jenn, 2026-11-12)

A switch in the header, beside the organization's name, reads "CRM | Fundraising". It shows
only for organizations with the Donations module, and never for board viewers. Each side has
its own main areas. The rule is in `docs/navigation-standard.md`. The switch is built as a list
(`components/orgs/app-switch.tsx`), so a later side, such as a Board side, can join it.

### Fundraising (under `/fundraising`)

| Area | Opens | Level 2 tabs | Covers |
|---|---|---|---|
| Overview | `/fundraising` | none | Setup steps, raised online this year, monthly donors, latest online gifts (each links to the donor in the CRM) |
| Giving pages | `/fundraising/pages` | Giving pages, Animals to sponsor | Giving pages and their editor, the animals list |
| Campaigns (people raising money module only) | `/fundraising/campaigns` | none | Each campaign's public page settings, its supporters' pages and teams, moderation, and the donors each page brought in |

| Events (events module only) | `/fundraising/events` | per event: Setup, Guests, Check-in, Report, and with the auction module Auction and Recorder | Events, their tickets and questions, the guest list, check-in at the door, and the event's numbers |

Public pages: `/c/<campaign>`, `/f/<supporter page>`, `/t/<team>`, `/e/<event>`, and a buyer's
tickets at `/tickets/<private link>`. Supporters (not staff) have
their own small area at `/fundraise`: their pages, and one page to manage each. It has only a
logo and Sign out, and nothing in it reaches an organization's records.

Campaigns, People raising money and Events join this list as they are built (brief Phases 3
and 4). One-time setup stays in Settings, under "Fundraising setup".

## CRM main areas (level 1)

Five, named for what people come to do. Always on screen: tabs across the top on a computer,
a tab bar along the bottom on a phone (under 640px wide).

| Area | Opens | Level 2 tabs | Covers |
|---|---|---|---|
| Home | `/app/orgs/{id}` | none | To-dos, Get set up, open batches, sample org notice |
| Donors | `/constituents` | All donors, Possible duplicates, Data health | Donor list and records, imports and Past imports (linked from the donor list and Data health), duplicates, merge history, Data health |
| Gifts | `/batches` | Batches, All gifts | Batches and batch entry, the gift list |
| Thank-yous | `/acknowledgments` | links on the page: templates, statements | Thank-you queue, templates, year-end statements |
| Reports | `/dashboard` | Board dashboard, Lists and downloads | The board dashboard, saved reports |

Board viewers see only Reports, and only the Dashboard in it.

## Settings (owners and admins)

Not a main area. A labeled "Settings" link sits beside the organization name (progressive
disclosure: administrative, so it is out of the main row, but visible text, never an icon).
Inside, one grouped list:

- Your organization: Team, Account and export, Billing
- Gifts: Funds, campaigns, appeals; Gift entry rules
- Fundraising setup (Donations module only): Public page look, Online receipts
- Connections: Stripe, Mailchimp, QuickBooks; Board sharing; Past imports

Help is a visible "Help" link in the top bar on every signed-in page.

## What adapts, and what never does

The five main areas never move, hide, or reorder. What is on Home adapts to where the
organization is:
- A new organization sees the setup guide.
- After setup, until the first gift, Home says "Ready for your first gift".
- After that, it shows the staff dashboard.

Role still decides who sees Settings, and board viewers see only Reports.

## Depth

At most three levels: main area, tab or settings page, detail. Examples: Donors, All donors,
one donor (the donor's own tabs are part of that page). Gifts, Batches, one batch.
Settings, Integrations. A fourth level means the content needs restructuring.

## How the code is laid out

Route groups keep the web addresses as they were while sharing each area's tab row:
`app/app/orgs/[orgId]/(donors)`, `(gifts)`, `(reports)`. Components:
`components/orgs/primary-nav.tsx` (level 1), `components/orgs/section-tabs.tsx` (level 2),
`components/settings/settings-nav.tsx`, `components/orgs/app-switch.tsx`. Old addresses
`/settings/giving` and `/settings/animals` redirect to `/fundraising/pages` and
`/fundraising/animals` (`next.config.ts`).

## Changes made on 2026-10-20

- Nine main items became five. Overview is now Home. Dashboard moved under Reports.
  Constituents is labeled Donors. Data health is Donors, Data health (it was briefly called Clean up). Team moved to Settings
  (its address is now `/settings/team`). Gifts gained an All gifts tab.
- Settings became one grouped list and gained Team, Account and export, and Billing.
