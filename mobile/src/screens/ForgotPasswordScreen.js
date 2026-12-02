import { useTheme } from "../context/ThemeContext";
import { useState, useMemo } from 'react';
import { Text, TextInput, Pressable, ActivityIndicator, KeyboardAvoidingView, Platform, StyleSheet } from 'react-native';
import { sendPasswordResetEmail } from 'firebase/auth';
import { auth } from '../services/firebase';
import { authErrorMessage } from '../utils/authErrors';

export default function ForgotPasswordScreen({ navigation }) {
    const { colors } = useTheme();
    const styles = useMemo(() => makeStyles(colors), [colors]);
    const [email, setEmail] = useState('');
    const [loading, setLoading] = useState(false);
    const [sent, setSent] = useState(false);
    const [error, setError] = useState('');

    async function handleSend() {
        setError('');
        if (!email.trim()) {
            setError("Please enter your email.");
            return;
        }
        setLoading(true);
        try {
            await sendPasswordResetEmail(auth, email.trim());
        } catch (e) {
            if (e.code !== "auth/user-not-found") {
                setError(authErrorMessage(e));
                setLoading(false);
                return;
            }
        }
        setSent(true);
        setLoading(false);
    }

    return (
        <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <Text style={styles.title}>Reset password</Text>
            {sent ? (
                <Text style={styles.text}>If an account with this email exists, we sent a link to reset the password.</Text>
            ) : (
                <>
                    <TextInput placeholderTextColor={colors.textFaint} style={styles.input} placeholder="example@email.com" value={email} onChangeText={setEmail}
                        autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
                    {!!error && <Text style={styles.error}>{error}</Text>}
                    <Pressable style={styles.button} onPress={handleSend} disabled={loading}>
                        {loading ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={styles.buttonText}>Send link</Text>}
                    </Pressable>
                </>
            )}
            <Pressable onPress={() => navigation.goBack()}>
                <Text style={styles.link}>Back to log in</Text>
            </Pressable>
        </KeyboardAvoidingView>
    );
}

const makeStyles = (c) => StyleSheet.create({
    container:
    { 
        flex: 1, 
        justifyContent: "center", 
        padding: 24, 
        gap: 12 
    },
    title: 
    { 
        color: c.text,
        fontSize: 28, 
        fontWeight: "700", 
        textAlign: "center", 
        marginBottom: 16 
    },
    text: 
    { 
        color: c.textMuted, 
        textAlign: 'center' 
    },
    input: 
    { 
        color: c.text,
        borderWidth: 1, 
        borderColor: c.borderStrong, 
        borderRadius: 8, 
        padding: 12, 
        fontSize: 16 
    },
    error: { color: c.danger },
    button: 
    { 
        backgroundColor: c.primary, 
        padding: 14, 
        borderRadius: 8, 
        alignItems: "center" 
    },
    buttonText: 
    { 
        color: c.onPrimary, 
        fontWeight: "600", 
        fontSize: 16 
    },
    link: 
    { 
        textAlign: "center", 
        color: c.accent, 
        marginTop: 8 
    },
});