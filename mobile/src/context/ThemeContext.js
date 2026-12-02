import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { useColorScheme } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { lightColors, darkColors } from "../theme/colors";

const KEY = "themeMode"; // "system" | "light" | "dark"
const ThemeContext = createContext(null);

export function ThemeProvider({ children }) {
    const systemScheme = useColorScheme();
    const [mode, setMode] = useState("system");
    const [loaded, setLoaded] = useState(false);

    useEffect(() => {
        AsyncStorage.getItem(KEY)
            .then((saved) => { if (["system", "light", "dark"].includes(saved)) setMode(saved); })
            .catch(() => {})
            .finally(() => setLoaded(true));
    }, []);

    const isDark = mode === "system" ? systemScheme === "dark" : mode === "dark";
    const value = useMemo(() => ({
        mode,
        isDark,
        colors: isDark ? darkColors : lightColors,
        setMode: (next) => {
            setMode(next);
            AsyncStorage.setItem(KEY, next).catch(() => {});
        },
    }), [mode, isDark]);

    //Wait for the saved choice, so the wrong theme does not flash on startup
    if (!loaded) return null;
    return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export const useTheme = () => useContext(ThemeContext);