import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useAuth } from '../context/AuthContext';

import LoadingScreen from '../screens/LoadingScreen';
import LoginScreen from '../screens/LoginScreen';
import RegisterScreen from '../screens/RegisterScreen';
import TrainerRegisterScreen from '../screens/TrainerRegisterScreen';
import ClientTabs from './ClientTabs';
import TrainerStatusScreen from '../screens/TrainerStatusScreen';
import UnsupportedRoleScreen from '../screens/UnsupportedRoleScreen';
import VerifyEmailScreen from '../screens/VerifyEmailScreen';
import ForgotPasswordScreen from '../screens/ForgotPasswordScreen';
import TrainerTabs from './TrainerTabs';
import { DefaultTheme, DarkTheme } from "@react-navigation/native";
import { useTheme } from "../context/ThemeContext";
import { navigationRef } from "./navigationRef";
import { usePushTaps } from "../hooks/usePushTaps";

const Stack = createNativeStackNavigator();

//Sets which screen to show based on auth state and role
function getMode({ user, profile, trainer, emailVerified }) {
    if (user === undefined) return "loading";
    if (user === null) return "auth";
    if (!emailVerified) return "verifyEmail";
    if (!profile) return "loading"; //loading or profile being created
    if (profile.role === "client") return "client";
    if (profile.role === "trainer") {
        if (!trainer) return "loading";
        if (trainer.status === "approved" && trainer.active) return "trainer";
        return "trainerStatus";
    }
    return "unsupported"; //admin
}

export default function RootNavigator() {
    const mode = getMode(useAuth());
    usePushTaps(mode === "client" || mode === "trainer");
    const { colors, isDark } = useTheme();
    const baseTheme = isDark ? DarkTheme : DefaultTheme;
    const navTheme = {
        ...baseTheme,
        colors: {
            ...baseTheme.colors,
            background: colors.background,
            card: colors.surface,
            text: colors.text,
            border: colors.border,
            primary: colors.primary,
        },
    };

    return (
        <NavigationContainer ref={navigationRef} theme={navTheme}>
            <Stack.Navigator screenOptions={{ headerShown: false }}>
                {mode === "loading" && (
                    <Stack.Screen name="Loading" component={LoadingScreen} />
                )}

                {mode === "auth" && (
                    <Stack.Group>
                        <Stack.Screen name="Login" component={LoginScreen} />
                        <Stack.Screen name="Register" component={RegisterScreen} />
                        <Stack.Screen name="TrainerRegister" component={TrainerRegisterScreen} />
                        <Stack.Screen name="ForgotPassword" component={ForgotPasswordScreen} />
                    </Stack.Group>
                )}

                {mode === "verifyEmail" && (
                    <Stack.Screen name="VerifyEmail" component={VerifyEmailScreen} />   
                )}

                {mode === "client" && (
                    <Stack.Screen name="ClientApp" component={ClientTabs} />
                )}

                {mode === "trainer" && (
                    <Stack.Screen name="TrainerApp" component={TrainerTabs} />
                )}

                {mode === "trainerStatus" && (
                    <Stack.Screen name="TrainerStatus" component={TrainerStatusScreen} />
                )}

                {mode === "unsupported" && (
                    <Stack.Screen name="Unsupported" component={UnsupportedRoleScreen} />
                )}
            </Stack.Navigator>
        </NavigationContainer>
    );
}