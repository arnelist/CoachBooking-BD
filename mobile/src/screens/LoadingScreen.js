import { useTheme } from "../context/ThemeContext";
import { useMemo } from "react";
import { View, ActivityIndicator, Button, StyleSheet } from "react-native";
import { useAuth } from "../context/AuthContext";
import { logOut } from "../services/auth";

export default function LoadingScreen() {
    const { colors } = useTheme();
    const styles = useMemo(() => makeStyles(colors), [colors]);
  const { user } = useAuth();
  return (
    <View style={styles.container}>
      <ActivityIndicator size="large" />
      {user && <Button title="Log out" onPress={() => logOut()} />}
    </View>
  );
}

const makeStyles = (c) => StyleSheet.create({
  container: { flex: 1, alignItems: "center", justifyContent: "center", gap: 16, backgroundColor: c.background },
});