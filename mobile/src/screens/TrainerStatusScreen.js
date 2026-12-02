import { useTheme } from "../context/ThemeContext";
import { useMemo } from "react";
import { View, Text, Pressable, StyleSheet } from "react-native";
import { signOut } from "firebase/auth";
import { auth } from "../services/firebase";
import { useAuth } from "../context/AuthContext";

export default function TrainerStatusScreen() {
    const { colors } = useTheme();
    const styles = useMemo(() => makeStyles(colors), [colors]);
  const { trainer } = useAuth();

  let title;
  let message;
  if (trainer.status === "pending") {
    title = "Registration submitted";
    message =
      "An administrator will review your details. Once your registration is approved, this screen will update automatically.";
  } else if (trainer.status === "rejected") {
    title = "Registration rejected";
    message = trainer.rejectionReason
      ? `Reason: ${trainer.rejectionReason}`
      : "No reason was provided.";
  } else {
    // status "approved", but active === false
    title = "Account deactivated";
    message = "Please contact the administrator for more information.";
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.message}>{message}</Text>
      <Pressable style={styles.button} onPress={() => signOut(auth)}>
        <Text style={styles.buttonText}>Log Out</Text>
      </Pressable>
    </View>
  );
}

const makeStyles = (c) => StyleSheet.create({
  container: { flex: 1, justifyContent: "center", padding: 24, gap: 16 },
  title: { color: c.text, fontSize: 24, fontWeight: "700", textAlign: "center" },
  message: { fontSize: 16, textAlign: "center", color: c.textSecondary },
  button: { backgroundColor: c.primary, padding: 14, borderRadius: 8, alignItems: "center" },
  buttonText: { color: c.onPrimary, fontWeight: "600", fontSize: 16 },
});