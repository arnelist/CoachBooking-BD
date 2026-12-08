//The trainer's totals are kept on the server (ratingSum, ratingCount)
export function ratingAverage(trainer) {
    return trainer.ratingCount > 0 ? trainer.ratingSum / trainer.ratingCount : null;
}

//"★ 4.8 (12)" or "No reviews yet"
export function ratingText(trainer) {
    const average = ratingAverage(trainer);
    return average === null ? "No reviews yet" : `★ ${average.toFixed(1)} (${trainer.ratingCount})`;
}
