import { useTheme } from "../context/ThemeContext";
import { useMemo } from "react";
import { View, Text, Button, StyleSheet } from "react-native";
import { signOut } from "firebase/auth";
import { auth } from "../services/firebase";

export default function UnsupportedRoleScreen() {
    const { colors } = useTheme();
    const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <View style={styles.container}>
      <Text style={styles.text}>Unsupported Role</Text>
      <Button title="Log out" onPress={() => signOut(auth)} />
    </View>
  );
}

const makeStyles = (c) => StyleSheet.create({
  container: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, backgroundColor: c.background },
  text: { color: c.text },
});