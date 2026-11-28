# Working on this repo

- Read DESIGN.md before any visual or copy change, and follow it. The site must not look AI-generated.
- Property data lives in `assets/properties.js`. Agreement wording lives in `assets/agreement.js` (used by the page and by the PDF, so they always match).
- `api/reserve.js` runs the reservation flow. Payments are demo unless `STRIPE_SECRET_KEY` is set; live keys are refused unless `STRIPE_ALLOW_LIVE=true`.
- Never invent APNs, prices, terms, testimonials or listings. Unknown terms show "To be confirmed".
- Leads and reservations are stored in the private Vercel Blob store. Do not wire them to a CRM without the owner's yes.
