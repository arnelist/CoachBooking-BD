import { useTheme } from "../context/ThemeContext";
import { useEffect, useState, useMemo } from 'react';
import { View, Text, Pressable, ActivityIndicator, StyleSheet } from 'react-native';
import { sendEmailVerification } from 'firebase/auth';
import { logOut } from '../services/auth';
import { auth } from '../services/firebase';
import { useAuth } from '../context/AuthContext';
import { authErrorMessage } from '../utils/authErrors';

const RESEND_SECONDS = 60;

export default function VerifyEmailScreen() {
    const { colors } = useTheme();
    const styles = useMemo(() => makeStyles(colors), [colors]);
    const { user, refreshEmailVerified } = useAuth();
    const [checking, setChecking] = useState(false);
    const [message, setMessage] = useState('');
    const [resendAt, setResendAt] = useState(0);
    const [now, setNow] = useState(Date.now());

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

    async function handleCheck() {
        setChecking(true);
        setMessage('');
        try {
            await refreshEmailVerified();
            if (!auth.currentUser.emailVerified) setMessage("Not verified yet. Open the link in the email first.");
        } catch (e) {
            setMessage(authErrorMessage(e));
        } finally {
            setChecking(false);
        }
    }
    
    return (
        <View style={styles.container}>
            <Text style={styles.title}>Verify your email</Text>
            <Text style={styles.text}>
                We sent a link to {user?.email}. Open it, then come back and press the button below. Check the spam folder too.
            </Text>

            {!!message && <Text style={styles.message}>{message}</Text>}

            <Pressable style={styles.button} onPress={handleCheck} disabled={checking}>
                {checking ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={styles.buttonText}>I have verified</Text>}
            </Pressable>
            <Pressable style={[styles.outline, cooldown > 0 && styles.disabled]} onPress={handleResend} disabled={cooldown > 0}>
                <Text style={styles.outlineText}>{cooldown > 0 ? `Resend in ${cooldown} s` : 'Resend email'}</Text>
            </Pressable>
            <Pressable onPress={() => logOut()}>
                <Text style={styles.link}>Log out</Text>
            </Pressable>
        </View>
    );
}

const makeStyles = (c) => StyleSheet.create({
    container: { flex: 1, justifyContent: 'center', padding: 24, gap: 12 },
    title: { fontSize: 26, fontWeight: '700', color: c.text, textAlign: 'center' },
    text: { color: c.textMuted, textAlign: 'center' },
    message: { color: c.text, textAlign: 'center' },
    button: { backgroundColor: c.primary, borderRadius: 8, padding: 14, alignItems: 'center' },
    buttonText: { color: c.onPrimary, fontWeight: '600' },
    outline: { borderWidth: 1, borderColor: c.primary, borderRadius: 8, padding: 14, alignItems: 'center' },
    outlineText: { fontWeight: '600', color: c.text },
    disabled: { opacity: 0.4 },
    link: { color: c.accent, textAlign: 'center', marginTop: 8 },
});