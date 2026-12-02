import { useEffect, useState } from 'react';
import { View, Text, Pressable, ActivityIndicator, StyleSheet } from 'react-native';
import { signOut, sendEmailVerification } from 'firebase/auth';
import { auth } from '../services/firebase';
import { useAuth } from '../context/AuthContext';
import { authErrorMessage } from '../utils/authErrors';

const RESEND_SECONDS = 60;

export default function VerifyEmailScreen() {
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
                {checking ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>I have verified</Text>}
            </Pressable>
            <Pressable style={[styles.outline, cooldown > 0 && styles.disabled]} onPress={handleResend} disabled={cooldown > 0}>
                <Text style={styles.outlineText}>{cooldown > 0 ? `Resend in ${cooldown} s` : 'Resend email'}</Text>
            </Pressable>
            <Pressable onPress={() => signOut(auth)}>
                <Text style={styles.link}>Log out</Text>
            </Pressable>
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, justifyContent: 'center', padding: 24, gap: 12 },
    title: { fontSize: 26, fontWeight: '700', color: '#111827', textAlign: 'center' },
    text: { color: '#6b7280', textAlign: 'center' },
    message: { color: '#111827', textAlign: 'center' },
    button: { backgroundColor: '#111827', borderRadius: 8, padding: 14, alignItems: 'center' },
    buttonText: { color: '#fff', fontWeight: '600' },
    outline: { borderWidth: 1, borderColor: '#111827', borderRadius: 8, padding: 14, alignItems: 'center' },
    outlineText: { fontWeight: '600', color: '#111827' },
    disabled: { opacity: 0.4 },
    link: { color: '#2563eb', textAlign: 'center', marginTop: 8 },
});