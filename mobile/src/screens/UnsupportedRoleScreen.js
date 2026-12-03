import { useTheme } from "../context/ThemeContext";
import { useMemo } from "react";
import { View, Text, Button, StyleSheet } from "react-native";
import { logOut } from "../services/auth";

export default function UnsupportedRoleScreen() {
    const { colors } = useTheme();
    const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <View style={styles.container}>
      <Text style={styles.text}>Unsupported Role</Text>
      <Button title="Log out" onPress={() => logOut()} />
    </View>
  );
}

const makeStyles = (c) => StyleSheet.create({
  container: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, backgroundColor: c.background },
  text: { color: c.text },
});