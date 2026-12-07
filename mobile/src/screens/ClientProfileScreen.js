import ListItem from "../components/ListItem";
import { useTheme } from "../context/ThemeContext";
import { useMemo } from "react";
import { View, Text, Pressable, StyleSheet } from "react-native";
import { useAuth } from "../context/AuthContext";
import { logOut } from "../services/auth";
import { useNotifications } from "../hooks/useNotifications";
import { useCreditPackages } from "../hooks/useCreditPackages";
import { countCredits } from "../utils/packages";

export default function ClientProfileScreen({ navigation }) {
    const { colors } = useTheme();
    const styles = useMemo(() => makeStyles(colors), [colors]);
    const { user, profile } = useAuth();
    const { unreadCount } = useNotifications(user.uid);
    const packages = useCreditPackages(user.uid);
    const credits = packages.reduce((sum, p) => sum + countCredits(p.credits), 0);

    return (
        <View style={styles.container}>
        <Text style={styles.name}>
            {profile.firstName} {profile.lastName}
        </Text>
        <Text style={styles.muted}>{profile.email}</Text>

        <ListItem title="My packages" subtitle="Prepaid sessions" meta={credits > 0 ? String(credits) : undefined} onPress={() => navigation.navigate("MyPackages")} />
        <ListItem title="Notifications" subtitle="Reservations, messages and reminders" meta={unreadCount > 0 ? String(unreadCount) : undefined} onPress={() => navigation.navigate("Notifications")} />
        <ListItem title="Settings" subtitle="Appearance and password" onPress={() => navigation.navigate("Settings")} />
        <ListItem title="Help" subtitle="Contact support or report a problem" onPress={() => navigation.navigate("Help")} />

        <Pressable style={styles.button} onPress={() => logOut()}>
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