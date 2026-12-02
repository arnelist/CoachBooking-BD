//Stripe accepts at least 0.50 EUR, the upper limit matches the Firestore rules
export const MIN_PRICE_CENTS = 50;
export const MAX_PRICE_CENTS = 1000000;

//45 -> 4500, 45.50 -> 4550, null if invalid or out of range
export function parsePriceToCents(input) {
    const normalized = input.trim().replace(',', '.');
    if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
    const cents = Math.round(parseFloat(normalized) * 100);
    return cents >= MIN_PRICE_CENTS && cents <= MAX_PRICE_CENTS ? cents : null;
}

//4500 -> 45.00
export function formatPrice(cents) {
    return new Intl.NumberFormat("lt-LT", { style: "currency", currency: "EUR" }).format(cents / 100);
}