// The reservation agreement text. Used by the portal to show the document and by
// the server to build the signed PDF, so both always say the same thing.
// DRAFT TEMPLATE: not reviewed by counsel. Do not remove the draft label until it is.

import { SELLER, RESERVATION_FEE_CENTS, termRows, money } from './properties.js';

export const AGREEMENT_VERSION = 'draft-2026-11-28';
export const DRAFT_LABEL = 'Draft template, pending legal review';

export function buildAgreement(property, buyer) {
  const fee = money(RESERVATION_FEE_CENTS / 100);
  const buyerName = buyer && buyer.name ? buyer.name : '[Buyer]';
  const addr = buyer && buyer.address ? buyer.address : '[Buyer mailing address]';

  return {
    title: 'Land Reservation Agreement and Owner-Finance Terms',
    version: AGREEMENT_VERSION,
    draftLabel: DRAFT_LABEL,
    parties: [
      ['Seller', SELLER.name],
      ['Buyer', buyerName],
      ['Buyer mailing address', addr],
    ],
    terms: termRows(property),
    clauses: [
      ['Reservation',
        `Seller agrees to hold the Property described above for Buyer, and to remove it from active marketing, on receipt of the reservation fee of ${fee}.`],
      ['Reservation fee',
        `The reservation fee of ${fee} is non-refundable. It covers title transfer and administrative costs. It is not a down payment and is not applied to the purchase price unless Seller confirms otherwise in writing.`],
      ['Owner financing',
        'Monthly payments begin after the reservation is complete, on the schedule and terms set out in the final land contract and promissory note. Any term shown above as "To be confirmed" or marked "(example)" is not final; Seller will state the actual terms in writing before the first monthly payment is due. Buyer is not bound to those terms until Buyer accepts them in writing.'],
      ['Final documents',
        'This agreement reserves the Property. Title transfer and the financing are completed through a separate land contract, promissory note and deed or other conveyance documents, which Seller will send to Buyer for signature.'],
      ['Raw land',
        'The Property is vacant, raw, undeveloped land. There may not be electricity, water, sewer or other utilities connected. Roads and access may be primitive. Any building, camping, RV use, septic system, well, solar system or residence may require county approval, permits, engineering and additional costs. Seller makes no promise that the Property can be built on or lived on.'],
      ['Buyer due diligence',
        'Buyer is responsible for confirming zoning, permitted uses, legal access, utilities, taxes, roads, restrictions, boundaries and building requirements with the appropriate county offices. Property information is believed to be accurate but is not guaranteed.'],
      ['No investment promise',
        'Seller does not promise appreciation, income, profit or investment returns. Buyer is purchasing vacant land for Buyer\'s own intended use.'],
      ['Electronic signature',
        'Buyer agrees to sign this agreement electronically and to receive documents about the Property electronically at the email address provided. Buyer may request a paper copy.'],
      ['Entire reservation',
        'This document records the reservation only. Prices, financing terms, availability and promotional offers are subject to Seller\'s written confirmation.'],
    ],
  };
}

// Plain-text rendering, used to hash exactly what was shown and signed.
export function agreementText(a) {
  const lines = [a.title, a.draftLabel, `Version ${a.version}`, ''];
  a.parties.forEach(([k, v]) => lines.push(`${k}: ${v}`));
  lines.push('');
  a.terms.forEach(([k, v]) => lines.push(`${k}: ${v}`));
  lines.push('');
  a.clauses.forEach(([h, t], i) => lines.push(`${i + 1}. ${h}. ${t}`));
  return lines.join('\n');
}
