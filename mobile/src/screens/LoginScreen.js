import { useTheme } from "../context/ThemeContext";
import { useState, useMemo } from 'react';
import { Image, Text, TextInput, Pressable, ActivityIndicator, KeyboardAvoidingView, Platform, StyleSheet } from 'react-native';
import { signInWithEmailAndPassword } from 'firebase/auth';
import { auth } from '../services/firebase';
import { authErrorMessage } from '../utils/authErrors';
import { commonStyles } from "../theme/commonStyles";

export default function LoginScreen({ navigation }) {
    const { colors } = useTheme();
    const styles = useMemo(() => makeStyles(colors), [colors]);

    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    async function handleLogin() {
        setError('');
        if (!email.trim() || !password) {
            setError('Please fill in all fields');
            return;
        }

        setLoading(true);
        try {
            await signInWithEmailAndPassword(auth, email.trim(), password);
        } catch (e) {
            setError(authErrorMessage(e));
        } finally {
            setLoading(false);
        }
    }

    return (
        <KeyboardAvoidingView
            style={styles.container}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
            <Image source={require('../../assets/logo.png')} style={styles.logo} />
            <Text style={styles.title}>CoachBooking</Text>

            <TextInput
                placeholderTextColor={colors.textFaint}
                style={styles.input}
                placeholder="example@email.com"
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                keyboardType="email-address"
                autoComplete="email"
            />
            <TextInput
                placeholderTextColor={colors.textFaint}
                style={styles.input}
                placeholder="Password..."
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                autoComplete="password"
            />

            {!!error && <Text style={styles.error}>{error}</Text>}

            <Pressable style={styles.button} onPress={handleLogin} disabled={loading}>
                {loading ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={styles.buttonText}>Log In</Text>}
            </Pressable>

            <Pressable onPress={() => navigation.navigate('ForgotPassword')}>
                <Text style={styles.link}>Forgot password?</Text>
            </Pressable>

            <Pressable onPress={() => navigation.navigate('Register')}>
                <Text style={styles.link}>Don't have an account? Sign Up</Text>
            </Pressable>
            
            <Pressable onPress={() => navigation.navigate('TrainerRegister')}>
                <Text style={styles.link}>Are you a trainer? Register here</Text>
            </Pressable>
        </KeyboardAvoidingView>
    );
}

const makeStyles = (c) => StyleSheet.create({
    ...commonStyles(c),
    container:
    { 
        flex: 1, 
        justifyContent: "center", 
        padding: 24, 
        gap: 12 
    },
    logo: { width: 88, height: 88, borderRadius: 20, alignSelf: "center", marginBottom: 8 },
    title: 
    { 
        color: c.text,
        fontSize: 28, 
        fontWeight: "700", 
        textAlign: "center", 
        marginBottom: 16 
    },
});