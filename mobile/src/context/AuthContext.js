import { createContext, useState, useEffect, useContext } from 'react';
import { onAuthStateChanged, updateProfile } from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { auth, db } from '../services/firebase';
import {httpsCallable} from "firebase/functions"
import { functions } from '../services/firebase';
import { registerForPush } from '../services/notifications';

const AuthContext = createContext(null);

//undefined - loading, null - none
export function AuthProvider({ children }) {
    const [user, setUser] = useState(undefined);
    const [profile, setProfile] = useState(undefined);
    const [trainer, setTrainer] = useState(undefined);
    const [emailVerified, setEmailVerified] = useState(false);

    useEffect(
        () => 
            onAuthStateChanged(auth, (u) => {
                setUser(u);
                setEmailVerified(!!u?.emailVerified);
            }),
        []
    );

    //Accounts created before displayName was set: fill it, so emails can greet the user by name
    useEffect(() => {
        if (!user || !profile || user.displayName) return;
        updateProfile(user, { displayName: `${profile.firstName} ${profile.lastName}` }).catch(() => {});
    }, [user, profile]);

    //After user opened link in email: reload user and refresh token (server reads email_verified)
    async function refreshEmailVerified() {
        await auth.currentUser.reload();
        if (!auth.currentUser.emailVerified) return;
        await auth.currentUser.getIdToken(true);
        setEmailVerified(true);
    }

    //profile and role
    useEffect(() => {
        if (!user) {
            setProfile(user === null ? null : undefined);
            return;
        }
        setProfile(undefined);

        let unsubscribe = () => {};
        let retryTimer = null;

        function listen(attempt) {
            unsubscribe = onSnapshot(
                doc(db, "users", user.uid),
                (snap) => setProfile(snap.exists() ? { id: snap.id, ...snap.data() } : null),
                (error) => {
                    console.log("Error fetching profile: ", error.code);
                    if (attempt < 3) retryTimer = setTimeout(() => listen(attempt + 1), 1000);
                }
            );
        }

        listen(1);
        return () => {
            unsubscribe();
            clearTimeout(retryTimer);
        };
    }, [user]);

    //Make sure the login token carries the role (also for accounts created before custom claims)
    useEffect(() => {
        if (!user || !profile?.role) return;
        let cancelled = false;
        let timer;
        async function sync(attempt) {
            try {
                const token = await user.getIdTokenResult();
                if (token.claims.role === profile.role) return;
                await httpsCallable(functions, "syncRole")();
                await user.getIdToken(true);
            } catch (e) {
                if (!cancelled && attempt < 3) timer = setTimeout(() => sync(attempt + 1), 2000);
                else console.warn("Role sync failed:", e.code);
            }
        }
        sync(1);
        return () => { cancelled = true; clearTimeout(timer); }
    }, [user, profile?.role]);

    //trainer state
    const isTrainer = profile?.role === "trainer";

    useEffect(() => {
        if (!user || !isTrainer) {
            setTrainer(null);
            return;
        }
        setTrainer(undefined);
        return onSnapshot(
            doc(db, 'trainers', user.uid), 
            (snap) => setTrainer(snap.exists() ? { id: snap.id, ...snap.data() } : null),
            (error) => {
                console.warn('Error fetching trainer:', error.code);
                setTrainer(null);
            }
        );
    }, [user, isTrainer]);

    //Register this phone for push once the account is ready
    useEffect(() => {
        if (!user || !profile || !emailVerified) return;
        registerForPush().catch((e) => console.warn("Push registration failed:", e.message));
    }, [user?.uid, profile?.role, emailVerified]);

    return (
        <AuthContext.Provider value={{ user, profile, trainer, emailVerified, refreshEmailVerified }}>
            {children}
        </AuthContext.Provider>
    );
}

export function useAuth() {
    return useContext(AuthContext);
}