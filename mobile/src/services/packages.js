import { httpsCallable } from "firebase/functions";
import { functions } from "./firebase";

const setPackagesEnabledFn = httpsCallable(functions, "setPackagesEnabled");
const getPackageOffersFn = httpsCallable(functions, "getPackageOffers");
const createPackagePurchaseFn = httpsCallable(functions, "createPackagePurchase");

export function setPackagesEnabled(enabled) {
    return setPackagesEnabledFn({ enabled });
}

//cart is optional: { "30": 2, "60": 6 }. Returns { offers, custom }, custom is the price of the cart
export async function getPackageOffers(trainerId, cart) {
    const { data } = await getPackageOffersFn(cart ? { trainerId, cart } : { trainerId });
    return data;
}

//offer is { offerKey } or { cart }. Returns { packageId, clientSecret }
export async function createPackagePurchase(trainerId, offer) {
    const { data } = await createPackagePurchaseFn({ trainerId, ...offer });
    return data;
}