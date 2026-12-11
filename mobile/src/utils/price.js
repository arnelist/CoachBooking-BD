export const MIN_RATE_CENTS = 100;
export const MAX_RATE_CENTS = 100000;

//45 -> 4500, 45.50 -> 4550, null if invalid or out of range
export function parsePriceToCents(input) {
    const normalized = input.trim().replace(',', '.');
    if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
    const cents = Math.round(parseFloat(normalized) * 100);
    return cents >= MIN_RATE_CENTS && cents <= MAX_RATE_CENTS ? cents : null;
}

//4500 -> 45.00
export function formatPrice(cents) {
    return new Intl.NumberFormat("lt-LT", { style: "currency", currency: "EUR" }).format(cents / 100);
}

//Price of one session: the same formula as on the server (hourly rate and length, rounded to a cent)
export const sessionPriceCents = (hourlyRateCents, minutes) => Math.floor((hourlyRateCents * minutes + 30) / 60);
