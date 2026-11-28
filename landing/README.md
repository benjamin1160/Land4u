# Costilla County land: Black Friday page and reservation portal

Lives in `landing/` of the Land4u repo. The Vercel projects `land4u` and `land-costilla-blackfriday` deploy this folder (Root Directory: `landing`, no framework).

- `index.html`: landing page (client copy, three parcels, info request form).
- `reserve.html` + `assets/reserve.js`: reserve flow (parcel, buyer, $250 fee, agreement + signature, confirmation).
- `assets/properties.js`: parcel data. `assets/agreement.js`: agreement wording (page and PDF use the same text).
- `api/lead.js`: info requests -> private Vercel Blob `leads/`.
- `api/reserve.js`: reservations -> private Vercel Blob `reservations/<ref>/` (record.json, agreement.pdf, agreement.txt, signature.png).
- Design rules: `DESIGN.md`.

## Payments
- No `STRIPE_SECRET_KEY`: demo checkout, no charge, clearly labelled on screen and in the PDF.
- `STRIPE_SECRET_KEY=sk_test_...`: real Stripe Checkout in test mode (card 4242 4242 4242 4242).
- Live: set `STRIPE_SECRET_KEY=sk_live_...` AND `STRIPE_ALLOW_LIVE=true`. Live keys are refused without the second variable.

## Still to fill in
- Owner-finance terms (monthly, term, interest, fees) per parcel in `assets/properties.js` and the financing table in `index.html`.
- Real parcel photos.
- Legal review of `assets/agreement.js`; then remove the draft label.
