//{ "60": 10, "30": 0 } -> "10 x 60 min"
export function describeCredits(credits) {
    return Object.entries(credits)
        .filter(([, count]) => count > 0)
        .map(([minutes, count]) => `${count} x ${minutes} min`)
        .join(", ");
}

export const countCredits = (credits) => Object.values(credits).reduce((sum, n) => sum + n, 0);