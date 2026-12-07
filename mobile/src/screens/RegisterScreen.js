import { useTheme } from "../context/ThemeContext";
import { useState, useMemo } from 'react';
import { Text, TextInput, Pressable, ActivityIndicator, KeyboardAvoidingView, Platform, StyleSheet, ScrollView } from 'react-native';
import { createUserWithEmailAndPassword, deleteUser, sendEmailVerification, updateProfile } from 'firebase/auth';
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { auth, db } from '../services/firebase';
import { authErrorMessage } from '../utils/authErrors';
import { formatName } from '../utils/format';

export default function RegisterScreen({ navigation }) {
    const { colors } = useTheme();
    const styles = useMemo(() => makeStyles(colors), [colors]);

    const [firstName, setFirstName] = useState('');
    const [lastName, setLastName] = useState('');
    const [email, setEmail] = useState('');
    const [email2, setEmail2] = useState('');
    const [password, setPassword] = useState('');
    const [password2, setPassword2] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    async function handleRegister() {
        setError('');
        if (!firstName.trim() || !lastName.trim() || !email.trim()) {
            setError('Please fill in all fields');
            return;
        }
        if (email.trim().toLowerCase() !== email2.trim().toLowerCase()) {
            setError('Email addresses do not match');
            return;
        }
        if (password.length < 6) {
            setError('Password must be at least 6 characters long');
            return;
        }
        if (password !== password2) {
            setError('Passwords do not match');
            return;
        }

        setLoading(true);
        let cred = null;
        try {
            cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
            await setDoc(doc(db, 'users', cred.user.uid), {
                firstName: formatName(firstName),
                lastName: formatName(lastName),
                email: cred.user.email,
                role: 'client',
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
            });
            await updateProfile(cred.user, {
                displayName: `${formatName(firstName)}`,
            });
            sendEmailVerification(cred.user).catch(() => {});
        } catch (e) {
            //if acc created but failed to write to db, delete the account to avoid role-less acc
            if (cred) await deleteUser(cred.user).catch(() => {});
            setError(authErrorMessage(e));
        } finally {
            setLoading(false);
        }
    }

    return (
        <KeyboardAvoidingView
            style={{ flex: 1 }}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            contentContainerStyle={styles.container}
            keyboardShouldPersistTaps="handled"
          >
            <Text style={styles.title}>Client Registration</Text>

            <TextInput
                placeholderTextColor={colors.textFaint}
                style={styles.input}
                placeholder="First Name..."
                value={firstName}
                onChangeText={setFirstName}
                autoCapitalize="words"
                autoComplete="given-name"
            />
            <TextInput
                placeholderTextColor={colors.textFaint}
                style={styles.input}
                placeholder="Last Name..."
                value={lastName}
                onChangeText={setLastName}
                autoCapitalize="words"
                autoComplete="family-name"
            />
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
                placeholder="Confirm email..."
                value={email2}
                onChangeText={setEmail2}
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
                autoComplete="new-password"
            />
            <TextInput
                placeholderTextColor={colors.textFaint}
                style={styles.input}
                placeholder="Confirm Password..."
                value={password2}
                onChangeText={setPassword2}
                secureTextEntry
                autoComplete="new-password"
            />

            {!!error && <Text style={styles.error}>{error}</Text>}

            <Pressable style={styles.button} onPress={handleRegister} disabled={loading}>
                {loading ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={styles.buttonText}>Sign Up</Text>}
            </Pressable>

            <Pressable onPress={() => navigation.popTo('Login')}>
                <Text style={styles.link}>Already have an account? Log In</Text>
            </Pressable>
            
            <Pressable onPress={() => navigation.navigate('TrainerRegister')}>
                <Text style={styles.link}>Are you a trainer? Register here</Text>
            </Pressable>
          </ScrollView>
        </KeyboardAvoidingView>
    );
}

const makeStyles = (c) => StyleSheet.create({
    container: { flexGrow: 1, justifyContent: "center", padding: 24, gap: 12 },
    title: { color: c.text, fontSize: 26, fontWeight: "700", textAlign: "center" },
    input: { color: c.text, borderWidth: 1, borderColor: c.borderStrong, borderRadius: 8, padding: 12, fontSize: 16 },
    error: { color: c.danger },
    button: { padding: 14, borderRadius: 8, alignItems: "center", justifyContent: "center", backgroundColor: c.primary },
    buttonText: { color: c.onPrimary, fontWeight: "600", fontSize: 16 },
    link: { textAlign: "center", color: c.accent, marginTop: 8 },
});