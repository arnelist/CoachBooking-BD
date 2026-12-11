import { useTheme } from "../context/ThemeContext";
import { useEffect, useState, useMemo } from 'react';
import { View, Text, TextInput, Pressable, ActivityIndicator, Alert, AppState, StyleSheet } from 'react-native';
import { sendEmailVerification, verifyBeforeUpdateEmail } from 'firebase/auth';
import { logOut } from '../services/auth';
import { auth } from '../services/firebase';
import { useAuth } from '../context/AuthContext';
import { authErrorMessage } from '../utils/authErrors';
import { commonStyles } from "../theme/commonStyles";

const RESEND_SECONDS = 60;
const CHECK_SECONDS = 4;

export default function VerifyEmailScreen() {
    const { colors } = useTheme();
    const styles = useMemo(() => makeStyles(colors), [colors]);
    const { user, refreshEmailVerified } = useAuth();
    const [message, setMessage] = useState('');
    const [resendAt, setResendAt] = useState(0);
    const [now, setNow] = useState(Date.now());
    const [changing, setChanging] = useState(false);
    const [newEmail, setNewEmail] = useState('');
    const [changeSent, setChangeSent] = useState(false);

    //Ticks every second, the remaining time comes from the clock (also correct after the app was in background)
    useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(timer);
    }, []);
    const cooldown = Math.max(0, Math.ceil((resendAt - now) / 1000));

    async function handleResend() {
        setMessage('');
        try {
            await sendEmailVerification(auth.currentUser);
            setResendAt(Date.now() + RESEND_SECONDS * 1000);
            setNow(Date.now());
            setMessage("Verification email sent.");
        } catch (e) {
            setMessage(authErrorMessage(e));
        }
    }

    //A typo in the address: the link goes to the new address, and the address changes only after it is opened
    async function handleChangeEmail() {
        setMessage('');
        try {
            await verifyBeforeUpdateEmail(auth.currentUser, newEmail.trim());
            setChangeSent(true);
            setMessage(`We sent a link to ${newEmail.trim()}. Open it, then log in again with the new address.`);
        } catch (e) {
            setMessage(authErrorMessage(e));
        }
    }

    //Checks by itself: every few seconds and when the app comes back from the mail app.
    //Once verified, the app switches to the home screen on its own
    useEffect(() => {
        const check = () => refreshEmailVerified().catch((e) => {
            //The address was changed through the link: the old session is no longer valid
            if (e?.code === 'auth/user-token-expired') {
                Alert.alert("Email changed", "Your email address was updated. Please log in with the new address.");
            }
        });
        const timer = setInterval(check, CHECK_SECONDS * 1000);
        const sub = AppState.addEventListener('change', (s) => s === 'active' && check());
        return () => {
            clearInterval(timer);
            sub.remove();
        };
    }, []);

    return (
        <View style={styles.container}>
            <Text style={styles.title}>Verify your email</Text>
            <Text style={styles.text}>
                We sent a link to {user?.email}. Open it and come back, this screen continues by itself. Check the spam folder too.
            </Text>

            {!!message && <Text style={styles.message}>{message}</Text>}

            <ActivityIndicator color={colors.textMuted} />
            <Pressable style={[styles.outline, cooldown > 0 && styles.disabled]} onPress={handleResend} disabled={cooldown > 0}>
                <Text style={styles.outlineText}>{cooldown > 0 ? `Resend in ${cooldown} s` : 'Resend email'}</Text>
            </Pressable>
            {changing ? (
                !changeSent && (
                    <>
                        <TextInput
                            placeholderTextColor={colors.textFaint}
                            style={styles.input}
                            placeholder="Correct email address..."
                            value={newEmail}
                            onChangeText={setNewEmail}
                            autoCapitalize="none"
                            keyboardType="email-address"
                            autoComplete="email"
                        />
                        <Pressable style={styles.outline} onPress={handleChangeEmail} disabled={!newEmail.trim()}>
                            <Text style={styles.outlineText}>Update email</Text>
                        </Pressable>
                    </>
                )
            ) : (
                <Pressable onPress={() => setChanging(true)}>
                    <Text style={styles.link}>Mistyped your email? Update it</Text>
                </Pressable>
            )}
            <Pressable onPress={() => logOut()}>
                <Text style={styles.link}>Log out</Text>
            </Pressable>
        </View>
    );
}

const makeStyles = (c) => StyleSheet.create({
    ...commonStyles(c),
    container: { flex: 1, justifyContent: 'center', padding: 24, gap: 12 },
    title: { fontSize: 26, fontWeight: '700', color: c.text, textAlign: 'center' },
    text: { color: c.textMuted, textAlign: 'center' },
    message: { color: c.text, textAlign: 'center' },
    button: { backgroundColor: c.primary, borderRadius: 8, padding: 14, alignItems: 'center' },
    buttonText: { color: c.onPrimary, fontWeight: '600' },
    outline: { borderWidth: 1, borderColor: c.primary, borderRadius: 8, padding: 14, alignItems: 'center' },
    outlineText: { fontWeight: '600', color: c.text },
    input: { borderWidth: 1, borderColor: c.borderStrong, borderRadius: 8, padding: 12, color: c.text, backgroundColor: c.surface },
    link: { color: c.accent, textAlign: 'center', marginTop: 8 },
});