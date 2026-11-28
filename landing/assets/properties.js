// Property data shared by the landing page, the reservation portal and the server.
// Only put facts here that come from the client or from a listing page we opened.
// null means "not known yet" and is shown as "To be confirmed".

export const SELLER = {
  name: 'American Prosperity Properties',
};

export const RESERVATION_FEE_CENTS = 25000; // $250, non-refundable

export const PROPERTIES = [
  {
    id: 'apn-71550070',
    badge: 'Black Friday',
    title: '5 Acres in Costilla County',
    place: 'Costilla County, Colorado',
    region: 'San Luis Valley',
    acres: 5,
    apn: '71550070',
    cashPrice: 7995,
    downPayment: 0,
    monthly: null,
    termMonths: null,
    interest: null,
    priceLine: '$7,995 · $0 down',
    source: 'Client offer',
    listingUrl: null,
    mapQuery: 'Costilla County, Colorado',
    mapZoom: 9,
    notes: [
      'High-desert landscape with surrounding Colorado mountain views',
      'Rio Grande River nearby',
      'Vacant, undeveloped land',
    ],
  },
  {
    id: 'war-eagle-trail-mesita',
    badge: null,
    title: '5.02 Acres off War Eagle Trail',
    place: 'Mesita, Costilla County, Colorado',
    region: 'San Luis Valley',
    acres: 5.02,
    apn: '715-06-150',
    cashPrice: 6499,
    downPayment: null,
    monthly: 129,
    termMonths: 84,
    interest: null,
    priceLine: '$6,499 cash or $129/mo for 84 months',
    source: 'Land.com listing 29338865',
    listingUrl: 'https://www.land.com/property/5.02-acres-in-costilla-county-colorado/29338865/',
    mapQuery: 'Mesita, CO 81152',
    mapZoom: 11,
    notes: [
      'Per the listing: camping and RV use for up to 14 days every 3 months',
      'Per the listing: mobile homes built after 1976 allowed if they meet county requirements',
      'Per the listing: no HOA',
    ],
  },
  {
    id: 'russ-rd-san-acacio',
    badge: null,
    title: '5.19 Acres on Russ Road',
    place: 'San Acacio, Costilla County, Colorado',
    region: 'San Luis Valley',
    acres: 5.19,
    apn: null,
    cashPrice: null,
    downPayment: null,
    monthly: 129,
    termMonths: null,
    interest: null,
    priceLine: '$129/mo · cash price on request',
    source: 'Land.com listing 29534839',
    listingUrl: 'https://www.land.com/property/russ-rd-san-acacio-colorado-81151/29534839/',
    mapQuery: 'San Acacio, CO 81151',
    mapZoom: 11,
    notes: [
      'Near the Rio Grande River, per the listing',
      'Listed as residential vacant land',
    ],
  },
];

export function getProperty(id) {
  return PROPERTIES.find((p) => p.id === id) || null;
}

export function money(n) {
  if (n === null || n === undefined) return null;
  return '$' + Number(n).toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
}

export const TBC = 'To be confirmed';

// Rows shown in the property ledger, the checkout summary and the agreement.
export function termRows(p) {
  return [
    ['Property', p.title],
    ['Location', p.place],
    ['APN', p.apn || 'Provided on request'],
    ['Acreage', `${p.acres} acres`],
    ['Purchase price', p.cashPrice != null ? money(p.cashPrice) : TBC],
    ['Down payment', p.downPayment != null ? money(p.downPayment) : TBC],
    ['Monthly payment', p.monthly != null ? money(p.monthly) : TBC],
    ['Term', p.termMonths != null ? `${p.termMonths} months` : TBC],
    ['Interest', p.interest != null ? p.interest : TBC],
    ['Reservation fee', `${money(RESERVATION_FEE_CENTS / 100)}, non-refundable (title transfer and admin)`],
  ];
}
