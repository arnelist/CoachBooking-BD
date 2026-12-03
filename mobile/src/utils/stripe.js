import * as Linking from "expo-linking";

//The payment form follows the app theme. Card data goes only to Stripe
export function paymentSheetParams(clientSecret, colors, isDark) {
    return {
        paymentIntentClientSecret: clientSecret,
        merchantDisplayName: "CoachBooking",
        returnURL: Linking.createURL("stripe-redirect"),
        style: isDark ? "alwaysDark" : "alwaysLight",
        appearance: {
            colors: {
                primary: colors.primary,
                background: colors.background,
                componentBackground: colors.surface,
                componentBorder: colors.borderStrong,
                componentDivider: colors.border,
                primaryText: colors.text,
                secondaryText: colors.textMuted,
                componentText: colors.text,
                placeholderText: colors.textFaint,
                icon: colors.textMuted,
                error: colors.danger,
            },
            //Dark text on the light "Pay" button in dark mode
            primaryButton: {
                colors: { background: colors.primary, text: colors.onPrimary, border: colors.primary },
            },
        },
    };
}