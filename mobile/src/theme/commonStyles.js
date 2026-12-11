//Styles repeated on many screens; a screen can override any key in its own makeStyles
const DIMMED = { opacity: 0.4 };

export const commonStyles = (c) => ({
    title: { fontSize: 16, fontWeight: "700", color: c.text },
    input: { color: c.text, borderWidth: 1, borderColor: c.borderStrong, borderRadius: 8, padding: 12, fontSize: 16 },
    error: { color: c.danger },
    button: { backgroundColor: c.primary, padding: 14, borderRadius: 8, alignItems: "center" },
    buttonText: { color: c.onPrimary, fontWeight: "600", fontSize: 16 },
    link: { textAlign: "center", color: c.accent, marginTop: 8 },
    muted: { color: c.textMuted },
    disabled: DIMMED,
    card: { backgroundColor: c.surface, borderRadius: 10, borderWidth: 1, borderColor: c.border, padding: 16, gap: 8 },
    subtitle: { color: c.textMuted }, //same look as muted
    pressed: { opacity: 0.6 },
    screen: { flex: 1 },
    buttonDisabled: DIMMED,
    textOnDark: { color: c.onPrimary },
});
