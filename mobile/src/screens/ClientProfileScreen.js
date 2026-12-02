import ListItem from "../components/ListItem";
import { useTheme } from "../context/ThemeContext";
import { useMemo } from "react";
import { View, Text, Pressable, StyleSheet } from "react-native";
import { signOut } from "firebase/auth";
import { auth } from "../services/firebase";
import { useAuth } from "../context/AuthContext";

export default function ClientProfileScreen({ navigation }) {
    const { colors } = useTheme();
    const styles = useMemo(() => makeStyles(colors), [colors]);
    const { profile } = useAuth();

    return (
        <View style={styles.container}>
        <Text style={styles.name}>
            {profile.firstName} {profile.lastName}
        </Text>
        <Text style={styles.muted}>{profile.email}</Text>

        <ListItem title="Settings" subtitle="Appearance and password" onPress={() => navigation.navigate("Settings")} />

        <Pressable style={styles.button} onPress={() => signOut(auth)}>
            <Text style={styles.buttonText}>Log out</Text>
        </Pressable>
        </View>
    );
}

const makeStyles = (c) => StyleSheet.create({
    container: { padding: 16, gap: 8 },
    name: { color: c.text, fontSize: 24, fontWeight: "700" },
    muted: { color: c.textMuted },
    button: {
        marginTop: 16,
        padding: 14,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: c.primary,
        alignItems: "center",
    },
    buttonText: { color: c.text, fontWeight: "600", fontSize: 16 },
});