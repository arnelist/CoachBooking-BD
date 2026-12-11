//Firestore security rules tests (NFR4)
//Runs against the local Firestore emulator with a demo project, real data is never used.
//Run from the tests folder: npm install, then npm run test:rules (needs Java 21+ for the emulator)
import { readFileSync } from "node:fs";
import {
    initializeTestEnvironment,
    assertSucceeds,
    assertFails,
} from "@firebase/rules-unit-testing";
import {
    doc, getDoc, setDoc, updateDoc, deleteDoc, addDoc, collection, getDocs,
    query, where, Timestamp, serverTimestamp,
} from "firebase/firestore";

//Emulator address is taken from FIRESTORE_EMULATOR_HOST, set by "firebase emulators:exec"
const env = await initializeTestEnvironment({
    projectId: "demo-coachbooking",
    firestore: { rules: readFileSync(new URL("../firestore.rules", import.meta.url), "utf8") },
});

const HOUR = 3600 * 1000;
const ts = (ms) => Timestamp.fromMillis(ms);
const now = Date.now();
const GEO_LOCATION = { name: "New", active: true, latitude: 54.6872, longitude: 25.2797, radiusMeters: 150 };
const ROLE = { admin: "admin", clientA: "client", clientB: "client", trainerT: "trainer", trainerU: "trainer", pendingP: "trainer", trainerX: "trainer", trainerUnverified: "trainer" };
const UNVERIFIED = new Set(["trainerUnverified"]);
const as = (uid) => env.authenticatedContext(uid, {
    email: `${uid}@t.lt`, role: ROLE[uid], email_verified: !UNVERIFIED.has(uid),
}).firestore();

//Same starting data before every case, written with rules disabled
async function seed() {
    await env.clearFirestore();
    await env.withSecurityRulesDisabled(async (ctx) => {
        const db = ctx.firestore();
        const users = {
            admin: { role: "admin", email: "admin@t.lt", firstName: "A", lastName: "A" },
            clientA: { role: "client", email: "a@t.lt", firstName: "C", lastName: "A" },
            clientB: { role: "client", email: "b@t.lt", firstName: "C", lastName: "B" },
            trainerT: { role: "trainer", email: "t@t.lt", firstName: "T", lastName: "T" },
            trainerU: { role: "trainer", email: "u@t.lt", firstName: "T", lastName: "U" },
            pendingP: { role: "trainer", email: "p@t.lt", firstName: "P", lastName: "P" },
            trainerX: { role: "trainer", email: "trainerX@t.lt", firstName: "T", lastName: "X" },
            adminNoClaim: { role: "admin", email: "adminNoClaim@t.lt", firstName: "A", lastName: "N" },
            trainerNoClaim: { role: "trainer", email: "trainerNoClaim@t.lt", firstName: "T", lastName: "N" },
            trainerUnverified: { role: "trainer", email: "trainerUnverified@t.lt", firstName: "T", lastName: "O" },
        };
        for (const [id, user] of Object.entries(users)) await setDoc(doc(db, "users", id), user);

        await setDoc(doc(db, "trainers", "trainerT"), { status: "approved", active: true, locationId: "L1", hourlyRateCents: 3000 });
        await setDoc(doc(db, "trainers", "trainerU"), { status: "approved", active: true, locationId: "L1", hourlyRateCents: 3000 });
        await setDoc(doc(db, "trainers", "pendingP"), { status: "pending", active: true, locationId: "L1", hourlyRateCents: 3000 });
        await setDoc(doc(db, "trainers", "trainerT", "private", "profile"), { email: "t@t.lt", cvPath: "trainers/trainerT/cv.pdf", cvName: "cv.pdf" });
        await setDoc(doc(db, "trainers", "trainerNoClaim"), { status: "approved", active: true, locationId: "L1", hourlyRateCents: 3000 });
        await setDoc(doc(db, "trainers", "trainerUnverified"), { status: "approved", active: true, locationId: "L1", hourlyRateCents: 3000 });                
        await setDoc(doc(db, "locations", "L1"), { name: "Active", active: true, latitude: 54.6872, longitude: 25.2797, radiusMeters: 150 });
        await setDoc(doc(db, "locations", "L2"), { name: "Hidden", active: false, latitude: 54.7, longitude: 25.3, radiusMeters: 150 });

        const slot = (trainerId, status) => ({
            trainerId, locationId: "L1", status, reservationId: null,
            startAt: ts(now + 48 * HOUR), endAt: ts(now + 99 * HOUR),
        });
        await setDoc(doc(db, "timeslots", "S1"), slot("trainerT", "free"));
        await setDoc(doc(db, "timeslots", "S2"), slot("trainerU", "free"));
        await setDoc(doc(db, "timeslots", "S3"), slot("trainerT", "booked"));

        await setDoc(doc(db, "reservations", "R1"), { clientId: "clientA", trainerId: "trainerT", status: "confirmed" });
        await setDoc(doc(db, "reservations", "R2"), { clientId: "clientB", trainerId: "trainerU", status: "confirmed" });
        await setDoc(doc(db, "payments", "P1"), { reservationId: "R1", status: "succeeded" });
        await setDoc(doc(db, "creditPackages", "K1"), { clientId: "clientA", trainerId: "trainerT", status: "active", credits: { "60": 10 } });
        await setDoc(doc(db, "creditLedger", "grant_K1"), { packageId: "K1", clientId: "clientA", trainerId: "trainerT", type: "granted" });
        await setDoc(doc(db, "auditLog", "L1"), { actorId: "admin", action: "trainer.update", targetType: "trainer", targetId: "trainerT", outcome: "success" });
        await setDoc(doc(db, "tickets", "T1"), { number: 1000, userId: "clientA", category: "bug", subject: "Crash", status: "open" });
        await setDoc(doc(db, "tickets", "T1", "ticketMessages", "TM1"), { from: "user", text: "It crashes" });
        await setDoc(doc(db, "counters", "tickets"), { next: 1001 });
        await setDoc(doc(db, "photoAccess", "clientA_trainerT"), { clientId: "clientA", trainerId: "trainerT" });
        await setDoc(doc(db, "reviews", "R1"), { clientId: "clientA", trainerId: "trainerT", rating: 5, comment: "Great", hidden: false });
        await setDoc(doc(db, "scheduleTemplates", "trainerT"), { enabled: true, rules: [], daysOff: [] });
        await setDoc(doc(db, "waitlist", "T1_clientA"), { clientId: "clientA", timeslotId: "T1", status: "waiting" });
        await setDoc(doc(db, "reviews", "R2"), { clientId: "clientA", trainerId: "trainerT", rating: 1, comment: "Hidden", hidden: true });

        await setDoc(doc(db, "conversations", "R1"), {
            reservationId: "R1", clientId: "clientA", trainerId: "trainerT", clientName: "C A", trainerName: "T T",
            date: "2030-01-01", startTime: "10:00", endTime: "11:00",
            lastMessage: "Hi", lastMessageAt: ts(now), lastSenderId: "clientA",
            unreadClient: 2, unreadTrainer: 1,
        });
        await setDoc(doc(db, "conversations", "R1", "messages", "M1"), { senderId: "clientA", text: "Hi", imagePath: null, createdAt: ts(now) });
        await setDoc(doc(db, "users", "clientA", "notifications", "N1"), { kind: "test", title: "T", body: "B", data: {}, readAt: null, createdAt: ts(now), deleteAt: ts(now + 30 * 24 * HOUR) });
    });
}

const guest = () => env.unauthenticatedContext().firestore();

//Valid new timeslot (tomorrow, 1 h), single fields can be overridden
//A valid new trainers document, as the registration screen writes it
const newTrainer = (overrides = {}) => ({
    firstName: "T", lastName: "X", specialization: "Yoga", education: "BSc", description: "",
    hourlyRateCents: 3000, locationId: "L1", status: "pending", rejectionReason: null, active: true,
    reviewedAt: null, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    ...overrides,
});

const newSlot = (trainerId, overrides = {}) => ({
    trainerId, locationId: "L1", status: "free", reservationId: null,
    startAt: ts(now + 24 * HOUR), endAt: ts(now + 25 * HOUR), ...overrides,
});

//[description, expected result, action, user id (null - not signed in)]
const cases = [
    //Client
    ["Client reads own reservation", "allow", (db) => getDoc(doc(db, "reservations", "R1")), "clientA"],
    ["Client reads another client's reservation", "deny", (db) => getDoc(doc(db, "reservations", "R2")), "clientA"],
    ["Client queries own reservations", "allow", (db) => getDocs(query(collection(db, "reservations"), where("clientId", "==", "clientA"))), "clientA"],
    ["Client queries all reservations", "deny", (db) => getDocs(collection(db, "reservations")), "clientA"],
    ["Client changes own reservation status", "deny", (db) => updateDoc(doc(db, "reservations", "R1"), { status: "cancelled" }), "clientA"],
    ["Client creates a reservation directly", "deny", (db) => setDoc(doc(db, "reservations", "X"), { clientId: "clientA", trainerId: "trainerT", status: "confirmed" }), "clientA"],
    ["Client creates a timeslot", "deny", (db) => addDoc(collection(db, "timeslots"), newSlot("clientA")), "clientA"],
    ["Client deletes a trainer's free timeslot", "deny", (db) => deleteDoc(doc(db, "timeslots", "S1")), "clientA"],
    ["Client edits a location", "deny", (db) => updateDoc(doc(db, "locations", "L1"), { name: "Hacked" }), "clientA"],
    ["Client creates a location", "deny", (db) => setDoc(doc(db, "locations", "L3"), { name: "New", active: true }), "clientA"],
    ["Client approves a pending trainer", "deny", (db) => updateDoc(doc(db, "trainers", "pendingP"), { status: "approved" }), "clientA"],
    ["Client changes own role to admin", "deny", (db) => updateDoc(doc(db, "users", "clientA"), { role: "admin" }), "clientA"],
    ["Client changes own name", "allow", (db) => updateDoc(doc(db, "users", "clientA"), { firstName: "New" }), "clientA"],
    ["Client reads another user's profile", "deny", (db) => getDoc(doc(db, "users", "clientB")), "clientA"],
    ["Client reads payments", "deny", (db) => getDoc(doc(db, "payments", "P1")), "clientA"],
    ["New user registers as admin", "deny", (db) => setDoc(doc(db, "users", "newbie"), { role: "admin", email: "newbie@t.lt" }), "newbie"],
    ["New user registers as client", "allow", (db) => setDoc(doc(db, "users", "newbie"), { firstName: "Nina", lastName: "Newbie", role: "client", email: "newbie@t.lt" }), "newbie"],
    ["New user registers with an empty name", "deny", (db) => setDoc(doc(db, "users", "newbie"), { firstName: "", lastName: "Newbie", role: "client", email: "newbie@t.lt" }), "newbie"],
    ["New user registers with a 200 character name", "deny", (db) => setDoc(doc(db, "users", "newbie"), { firstName: "A".repeat(200), lastName: "Newbie", role: "client", email: "newbie@t.lt" }), "newbie"],
    ["Client changes own name to a 200 character one", "deny", (db) => updateDoc(doc(db, "users", "clientA"), { firstName: "A".repeat(200) }), "clientA"],
    ["New user registers with an extra field", "deny", (db) => setDoc(doc(db, "users", "newbie"), { role: "client", email: "newbie@t.lt", credits: 99 }), "newbie"],
    ["Client reads a pending trainer", "deny", (db) => getDoc(doc(db, "trainers", "pendingP")), "clientA"],
    ["Client reads an approved trainer", "allow", (db) => getDoc(doc(db, "trainers", "trainerT")), "clientA"],

    //Trainer
    ["Trainer reads assigned reservation", "allow", (db) => getDoc(doc(db, "reservations", "R1")), "trainerT"],
    ["Trainer reads another trainer's reservation", "deny", (db) => getDoc(doc(db, "reservations", "R2")), "trainerT"],
    ["Trainer changes assigned reservation", "deny", (db) => updateDoc(doc(db, "reservations", "R1"), { status: "noShow" }), "trainerT"],
    ["Trainer creates a timeslot directly (must use createTimeslot", "deny", (db) => addDoc(collection(db, "timeslots"), newSlot("trainerT")), "trainerT"],
    ["Trainer creates timeslot for another trainer", "deny", (db) => addDoc(collection(db, "timeslots"), newSlot("trainerU")), "trainerT"],
    ["Trainer deletes own free timeslot", "allow", (db) => deleteDoc(doc(db, "timeslots", "S1")), "trainerT"],
    ["Trainer deletes another trainer's timeslot", "deny", (db) => deleteDoc(doc(db, "timeslots", "S2")), "trainerT"],
    ["Trainer deletes own booked timeslot", "deny", (db) => deleteDoc(doc(db, "timeslots", "S3")), "trainerT"],
    ["Trainer marks own timeslot as booked", "deny", (db) => updateDoc(doc(db, "timeslots", "S1"), { status: "booked" }), "trainerT"],   
    ["Trainer edits own trainer profile", "deny", (db) => updateDoc(doc(db, "trainers", "trainerT"), { hourlyRateCents: 1 }), "trainerT"],
    ["Trainer edits own description directly", "deny", (db) => updateDoc(doc(db, "trainers", "trainerT"), { description: "x" }), "trainerT"],
    ["Trainer edits a location", "deny", (db) => updateDoc(doc(db, "locations", "L1"), { name: "Hacked" }), "trainerT"],
    ["Trainer registers as already approved", "deny", (db) => setDoc(doc(db, "trainers", "trainerX"), { status: "approved", active: true, hourlyRateCents: 3000 }), "trainerX"],

    //Trainer registration (rules for the trainers document and its private/profile document)
    ["Trainer registers with a valid profile", "allow", (db) => setDoc(doc(db, "trainers", "trainerX"), newTrainer()), "trainerX"],
    ["Trainer registers with a price below 1 EUR/hour", "deny", (db) => setDoc(doc(db, "trainers", "trainerX"), newTrainer({ hourlyRateCents: 99 })), "trainerX"],
    ["Trainer registers with the minimum price (1 EUR/hour)", "allow", (db) => setDoc(doc(db, "trainers", "trainerX"), newTrainer({ hourlyRateCents: 100 })), "trainerX"],
    ["Trainer registers with a price above 1000 EUR", "deny", (db) => setDoc(doc(db, "trainers", "trainerX"), newTrainer({ hourlyRateCents: 100001 })), "trainerX"],
    ["Trainer registers with specialization of 80 characters", "allow", (db) => setDoc(doc(db, "trainers", "trainerX"), newTrainer({ specialization: "s".repeat(80) })), "trainerX"],
    ["Trainer registers with specialization over 80 characters", "deny", (db) => setDoc(doc(db, "trainers", "trainerX"), newTrainer({ specialization: "s".repeat(81) })), "trainerX"],
    ["Trainer registers with an empty specialization", "deny", (db) => setDoc(doc(db, "trainers", "trainerX"), newTrainer({ specialization: "" })), "trainerX"],
    ["Trainer registers with education over 500 characters", "deny", (db) => setDoc(doc(db, "trainers", "trainerX"), newTrainer({ education: "e".repeat(501) })), "trainerX"],
    ["Trainer registers with description over 1000 characters", "deny", (db) => setDoc(doc(db, "trainers", "trainerX"), newTrainer({ description: "d".repeat(1001) })), "trainerX"],
    ["Trainer registers with a non-existent location", "deny", (db) => setDoc(doc(db, "trainers", "trainerX"), newTrainer({ locationId: "NOPE" })), "trainerX"],
    ["Trainer registers with an extra field", "deny", (db) => setDoc(doc(db, "trainers", "trainerX"), newTrainer({ rating: 5 })), "trainerX"],
    ["Trainer creates own private profile", "allow", (db) => setDoc(doc(db, "trainers", "trainerX", "private", "profile"), { email: "trainerX@t.lt", cvPath: null, cvName: null }), "trainerX"],
    ["Trainer creates private profile with another email", "deny", (db) => setDoc(doc(db, "trainers", "trainerX", "private", "profile"), { email: "other@t.lt", cvPath: null, cvName: null }), "trainerX"],
    ["Trainer creates private profile with a foreign CV path", "deny", (db) => setDoc(doc(db, "trainers", "trainerX", "private", "profile"), { email: "trainerX@t.lt", cvPath: "trainers/trainerT/cv.pdf", cvName: "cv.pdf" }), "trainerX"],
    ["Trainer creates private profile with an extra field", "deny", (db) => setDoc(doc(db, "trainers", "trainerX", "private", "profile"), { email: "trainerX@t.lt", cvPath: null, cvName: null, admin: true }), "trainerX"],
    ["Trainer reads own private profile", "allow", (db) => getDoc(doc(db, "trainers", "trainerT", "private", "profile")), "trainerT"],
    ["Trainer edits own private profile", "deny", (db) => updateDoc(doc(db, "trainers", "trainerT", "private", "profile"), { email: "x@t.lt" }), "trainerT"],
    ["Another trainer reads a private profile", "deny", (db) => getDoc(doc(db, "trainers", "trainerT", "private", "profile")), "trainerU"],
    ["Client reads a trainer's private profile", "deny", (db) => getDoc(doc(db, "trainers", "trainerT", "private", "profile")), "clientA"],
    ["Admin reads a trainer's private profile", "allow", (db) => getDoc(doc(db, "trainers", "trainerT", "private", "profile")), "admin"],

    //Admin
    ["Admin approves a pending trainer", "allow", (db) => updateDoc(doc(db, "trainers", "pendingP"), { status: "approved" }), "admin"],
    ["Admin creates a location with coordinates", "allow", (db) => setDoc(doc(db, "locations", "L3"), GEO_LOCATION), "admin"],
    ["Admin creates a location without coordinates", "deny", (db) => setDoc(doc(db, "locations", "L3"), { name: "New", active: true }), "admin"],
    ["Admin creates a location with latitude above 90", "deny", (db) => setDoc(doc(db, "locations", "L3"), { ...GEO_LOCATION, latitude: 91 }), "admin"],
    ["Admin creates a location with longitude below -180", "deny", (db) => setDoc(doc(db, "locations", "L3"), { ...GEO_LOCATION, longitude: -181 }), "admin"],
    ["Admin creates a location with radius below 50 m", "deny", (db) => setDoc(doc(db, "locations", "L3"), { ...GEO_LOCATION, radiusMeters: 49 }), "admin"],
    ["Admin creates a location with radius above 1000 m", "deny", (db) => setDoc(doc(db, "locations", "L3"), { ...GEO_LOCATION, radiusMeters: 1001 }), "admin"],
    ["Admin creates a location with a decimal radius", "deny", (db) => setDoc(doc(db, "locations", "L3"), { ...GEO_LOCATION, radiusMeters: 150.5 }), "admin"],
    ["Admin edits a location", "allow", (db) => updateDoc(doc(db, "locations", "L1"), { name: "Renamed" }), "admin"],
    ["Admin hides a location that has coordinates", "allow", (db) => updateDoc(doc(db, "locations", "L1"), { active: false }), "admin"],
    ["Admin moves a location to an invalid latitude", "deny", (db) => updateDoc(doc(db, "locations", "L1"), { latitude: 200 }), "admin"],
    ["Admin reads hidden location", "allow", (db) => getDoc(doc(db, "locations", "L2")), "admin"],
    ["Admin reads payments", "allow", (db) => getDoc(doc(db, "payments", "P1")), "admin"],
    ["Admin without the role claim reads payments", "deny", (db) => getDoc(doc(db, "payments", "P1")), "adminNoClaim"],
    ["Admin without the role claim edits a location", "deny", (db) => updateDoc(doc(db, "locations", "L1"), { name: "Hacked" }), "adminNoClaim"],
    ["Admin changes a reservation directly", "deny", (db) => updateDoc(doc(db, "reservations", "R1"), { status: "cancelled" }), "admin"],
    ["Admin changes a user's role", "deny", (db) => updateDoc(doc(db, "users", "clientA"), { role: "admin" }), "admin"],

    //Chat (conversation ID = reservation ID, messages are written only by the sendMessage function)
    ["Client reads own conversation", "allow", (db) => getDoc(doc(db, "conversations", "R1")), "clientA"],
    ["Trainer reads own conversation", "allow", (db) => getDoc(doc(db, "conversations", "R1")), "trainerT"],
    ["Other client reads a conversation", "deny", (db) => getDoc(doc(db, "conversations", "R1")), "clientB"],
    ["Other trainer reads a conversation", "deny", (db) => getDoc(doc(db, "conversations", "R1")), "trainerU"],
    ["Admin reads a conversation", "deny", (db) => getDoc(doc(db, "conversations", "R1")), "admin"],
    ["Client queries own conversations", "allow", (db) => getDocs(query(collection(db, "conversations"), where("clientId", "==", "clientA"))), "clientA"],
    ["Client queries all conversations", "deny", (db) => getDocs(collection(db, "conversations")), "clientA"],
    ["Client creates a conversation directly", "deny", (db) => setDoc(doc(db, "conversations", "R2"), { reservationId: "R2", clientId: "clientB", trainerId: "trainerU", unreadClient: 0, unreadTrainer: 0 }), "clientB"],
    ["Client resets own unread counter", "allow", (db) => updateDoc(doc(db, "conversations", "R1"), { unreadClient: 0 }), "clientA"],
    ["Trainer resets own unread counter", "allow", (db) => updateDoc(doc(db, "conversations", "R1"), { unreadTrainer: 0 }), "trainerT"],
    ["Client resets the unread counter of the trainer", "deny", (db) => updateDoc(doc(db, "conversations", "R1"), { unreadTrainer: 0 }), "clientA"],
    ["Client sets own unread counter above zero", "deny", (db) => updateDoc(doc(db, "conversations", "R1"), { unreadClient: 5 }), "clientA"],
    ["Client edits the conversation preview", "deny", (db) => updateDoc(doc(db, "conversations", "R1"), { lastMessage: "Fake" }), "clientA"],
    ["Participant deletes a conversation", "deny", (db) => deleteDoc(doc(db, "conversations", "R1")), "clientA"],
    ["Participant reads messages", "allow", (db) => getDocs(collection(db, "conversations", "R1", "messages")), "trainerT"],
    ["Other client reads messages", "deny", (db) => getDocs(collection(db, "conversations", "R1", "messages")), "clientB"],
    ["Guest reads messages", "deny", (db) => getDocs(collection(db, "conversations", "R1", "messages")), null],
    ["Participant writes a message directly", "deny", (db) => addDoc(collection(db, "conversations", "R1", "messages"), { senderId: "clientA", text: "Hello", imagePath: null, createdAt: serverTimestamp() }), "clientA"],
    ["Non-participant writes a message directly", "deny", (db) => addDoc(collection(db, "conversations", "R1", "messages"), { senderId: "clientB", text: "Hello", imagePath: null, createdAt: serverTimestamp() }), "clientB"],
    ["Participant edits a message", "deny", (db) => updateDoc(doc(db, "conversations", "R1", "messages", "M1"), { text: "Edited" }), "clientA"],
    ["Participant deletes a message", "deny", (db) => deleteDoc(doc(db, "conversations", "R1", "messages", "M1")), "clientA"],

    //In-app notifications (written only by the server)
    ["Owner reads own notification", "allow", (db) => getDoc(doc(db, "users", "clientA", "notifications", "N1")), "clientA"],
    ["Owner queries own notifications", "allow", (db) => getDocs(collection(db, "users", "clientA", "notifications")), "clientA"],
    ["Other user reads a notification", "deny", (db) => getDoc(doc(db, "users", "clientA", "notifications", "N1")), "clientB"],
    ["Admin reads a notification", "deny", (db) => getDoc(doc(db, "users", "clientA", "notifications", "N1")), "admin"],
    ["Owner marks a notification as read", "allow", (db) => updateDoc(doc(db, "users", "clientA", "notifications", "N1"), { readAt: serverTimestamp() }), "clientA"],
    ["Owner sets readAt to a non-timestamp", "deny", (db) => updateDoc(doc(db, "users", "clientA", "notifications", "N1"), { readAt: true }), "clientA"],
    ["Owner edits a notification text", "deny", (db) => updateDoc(doc(db, "users", "clientA", "notifications", "N1"), { title: "Hacked" }), "clientA"],
    ["Owner deletes a notification", "allow", (db) => deleteDoc(doc(db, "users", "clientA", "notifications", "N1")), "clientA"],
    ["Other user deletes a notification", "deny", (db) => deleteDoc(doc(db, "users", "clientA", "notifications", "N1")), "clientB"],
    ["Owner creates a notification", "deny", (db) => setDoc(doc(db, "users", "clientA", "notifications", "N2"), { kind: "test", title: "T", body: "B", data: {}, readAt: null }), "clientA"],

    //Push preferences
    ["Owner switches a push kind off", "allow", (db) => updateDoc(doc(db, "users", "clientA"), { "pushPrefs.message": false, updatedAt: serverTimestamp() }), "clientA"],
    ["Owner sets an unknown push kind", "deny", (db) => updateDoc(doc(db, "users", "clientA"), { "pushPrefs.spam": false }), "clientA"],
    ["Owner sets a push kind to a non-boolean", "deny", (db) => updateDoc(doc(db, "users", "clientA"), { "pushPrefs.message": "no" }), "clientA"],
    ["Admin changes another user's push preferences", "deny", (db) => updateDoc(doc(db, "users", "clientA"), { "pushPrefs.message": false }), "admin"],
    ["Admin still edits a user's name", "allow", (db) => updateDoc(doc(db, "users", "clientA"), { firstName: "Renamed" }), "admin"],

    //Email preference
    ["Owner switches emails off", "allow", (db) => updateDoc(doc(db, "users", "clientA"), { emailNotifications: false, updatedAt: serverTimestamp() }), "clientA"],
    ["Owner sets the email preference to a non-boolean", "deny", (db) => updateDoc(doc(db, "users", "clientA"), { emailNotifications: "no" }), "clientA"],
    ["Admin changes another user's email preference", "deny", (db) => updateDoc(doc(db, "users", "clientA"), { emailNotifications: false }), "admin"],

    //Rate limit counters belong to the server only
    ["Client reads own rate limit counter", "deny", (db) => getDoc(doc(db, "rateLimits", "clientA_sendMessage")), "clientA"],
    ["Client resets own rate limit counter", "deny", (db) => setDoc(doc(db, "rateLimits", "clientA_sendMessage"), { count: 0 }), "clientA"],
    ["Admin writes a rate limit counter", "deny", (db) => setDoc(doc(db, "rateLimits", "clientA_sendMessage"), { count: 0 }), "admin"],

    //Session packages and the credit ledger are written only by the server
    ["Client reads own package", "allow", (db) => getDoc(doc(db, "creditPackages", "K1")), "clientA"],
    ["Trainer reads a package bought from them", "allow", (db) => getDoc(doc(db, "creditPackages", "K1")), "trainerT"],
    ["Another client reads the package", "deny", (db) => getDoc(doc(db, "creditPackages", "K1")), "clientB"],
    ["Another trainer reads the package", "deny", (db) => getDoc(doc(db, "creditPackages", "K1")), "trainerU"],
    ["Client adds credits to own package", "deny", (db) => updateDoc(doc(db, "creditPackages", "K1"), { credits: { "60": 99 } }), "clientA"],
    ["Client creates an active package", "deny", (db) => setDoc(doc(db, "creditPackages", "K2"), { clientId: "clientA", trainerId: "trainerT", status: "active", credits: { "60": 5 } }), "clientA"],
    ["Client deletes own package", "deny", (db) => deleteDoc(doc(db, "creditPackages", "K1")), "clientA"],
    ["Client reads own ledger entry", "allow", (db) => getDoc(doc(db, "creditLedger", "grant_K1")), "clientA"],
    ["Trainer reads the ledger", "deny", (db) => getDoc(doc(db, "creditLedger", "grant_K1")), "trainerT"],
    ["Client edits the ledger", "deny", (db) => updateDoc(doc(db, "creditLedger", "grant_K1"), { type: "returned" }), "clientA"],
    ["Admin reads the audit log", "allow", (db) => getDoc(doc(db, "auditLog", "L1")), "admin"],
    ["Trainer reads the audit log", "deny", (db) => getDoc(doc(db, "auditLog", "L1")), "trainerT"],
    ["Admin edits the audit log", "deny", (db) => updateDoc(doc(db, "auditLog", "L1"), { outcome: "failed" }), "admin"],
    ["Admin deletes an audit log entry", "deny", (db) => deleteDoc(doc(db, "auditLog", "L1")), "admin"],
    ["Client reads own ticket", "allow", (db) => getDoc(doc(db, "tickets", "T1")), "clientA"],
    ["Client queries own tickets", "allow", (db) => getDocs(query(collection(db, "tickets"), where("userId", "==", "clientA"))), "clientA"],
    ["Client reads own ticket message", "allow", (db) => getDoc(doc(db, "tickets", "T1", "ticketMessages", "TM1")), "clientA"],
    ["Other client reads the ticket", "deny", (db) => getDoc(doc(db, "tickets", "T1")), "clientB"],
    ["Other client reads the ticket message", "deny", (db) => getDoc(doc(db, "tickets", "T1", "ticketMessages", "TM1")), "clientB"],
    ["Client queries all tickets", "deny", (db) => getDocs(collection(db, "tickets")), "clientA"],
    ["Trainer reads another user's ticket", "deny", (db) => getDoc(doc(db, "tickets", "T1")), "trainerT"],
    ["Admin reads a ticket", "allow", (db) => getDoc(doc(db, "tickets", "T1")), "admin"],
    ["Admin reads a ticket message", "allow", (db) => getDoc(doc(db, "tickets", "T1", "ticketMessages", "TM1")), "admin"],
    ["Client creates a ticket directly", "deny", (db) => setDoc(doc(db, "tickets", "T2"), { userId: "clientA", status: "open" }), "clientA"],
    ["Client closes own ticket", "deny", (db) => updateDoc(doc(db, "tickets", "T1"), { status: "closed" }), "clientA"],
    ["Client adds a ticket message directly", "deny", (db) => setDoc(doc(db, "tickets", "T1", "ticketMessages", "TM2"), { from: "admin", text: "Fixed" }), "clientA"],
    ["Admin writes a ticket directly", "deny", (db) => updateDoc(doc(db, "tickets", "T1"), { status: "closed" }), "admin"],
    ["Admin reads the ticket counter", "deny", (db) => getDoc(doc(db, "counters", "tickets")), "admin"],
    ["Client B reads a visible review", "allow", (db) => getDoc(doc(db, "reviews", "R1")), "clientB"],
    ["Client B queries visible reviews of a trainer", "allow", (db) => getDocs(query(collection(db, "reviews"), where("trainerId", "==", "trainerT"), where("hidden", "==", false))), "clientB"],
    ["Client B reads a hidden review", "deny", (db) => getDoc(doc(db, "reviews", "R2")), "clientB"],
    ["Client B queries all reviews of a trainer", "deny", (db) => getDocs(query(collection(db, "reviews"), where("trainerId", "==", "trainerT"))), "clientB"],
    ["Author reads own hidden review", "allow", (db) => getDoc(doc(db, "reviews", "R2")), "clientA"],
    ["Trainer reads own hidden review", "allow", (db) => getDoc(doc(db, "reviews", "R2")), "trainerT"],
    ["Admin reads a hidden review", "allow", (db) => getDoc(doc(db, "reviews", "R2")), "admin"],
    ["Trainer reads own weekly template", "allow", (db) => getDoc(doc(db, "scheduleTemplates", "trainerT")), "trainerT"],
    ["Client reads a weekly template", "deny", (db) => getDoc(doc(db, "scheduleTemplates", "trainerT")), "clientA"],
    ["Trainer writes own weekly template directly", "deny", (db) => setDoc(doc(db, "scheduleTemplates", "trainerT"), { enabled: true, rules: [], daysOff: [] }), "trainerT"],
    ["Client reads own waitlist entry", "allow", (db) => getDoc(doc(db, "waitlist", "T1_clientA")), "clientA"],
    ["Client B reads someone else's waitlist entry", "deny", (db) => getDoc(doc(db, "waitlist", "T1_clientA")), "clientB"],
    ["Client joins a waitlist directly", "deny", (db) => setDoc(doc(db, "waitlist", "T1_clientB"), { clientId: "clientB", timeslotId: "T1", status: "waiting" }), "clientB"],
    ["Client changes own waitlist status directly", "deny", (db) => updateDoc(doc(db, "waitlist", "T1_clientA"), { status: "offered" }), "clientA"],
    ["Client writes a review directly", "deny", (db) => setDoc(doc(db, "reviews", "R3"), { clientId: "clientA", trainerId: "trainerT", rating: 5, hidden: false }), "clientA"],
    ["Client edits own rating directly", "deny", (db) => updateDoc(doc(db, "reviews", "R1"), { rating: 1 }), "clientA"],
    ["Trainer replies directly", "deny", (db) => updateDoc(doc(db, "reviews", "R1"), { reply: { text: "Thanks" } }), "trainerT"],
    ["Admin hides a review directly", "deny", (db) => updateDoc(doc(db, "reviews", "R1"), { hidden: true }), "admin"],
    ["Trainer reads a photo access document", "deny", (db) => getDoc(doc(db, "photoAccess", "clientA_trainerT")), "trainerT"],
    ["Admin reads a photo access document", "deny", (db) => getDoc(doc(db, "photoAccess", "clientA_trainerT")), "admin"],
    ["Client creates a photo access document", "deny", (db) => setDoc(doc(db, "photoAccess", "clientA_trainerU"), { clientId: "clientA", trainerId: "trainerU" }), "clientA"],

    //Not signed in
    ["Guest reads active location", "allow", (db) => getDoc(doc(db, "locations", "L1")), null],
    ["Guest reads hidden location", "deny", (db) => getDoc(doc(db, "locations", "L2")), null],
    ["Guest reads timeslots", "deny", (db) => getDocs(collection(db, "timeslots")), null],
    ["Guest reads reservations", "deny", (db) => getDoc(doc(db, "reservations", "R1")), null],
];

let passed = 0;
for (const [name, expected, action, uid] of cases) {
    await seed();
    const db = uid ? as(uid) : guest();
    try {
        if (expected === "allow") await assertSucceeds(action(db));
        else await assertFails(action(db));
        passed++;
        console.log(`PASS  [${expected.padEnd(5)}] ${uid ?? "guest"}: ${name}`);
    } catch (e) {
        console.log(`FAIL  [${expected.padEnd(5)}] ${uid ?? "guest"}: ${name}`);
        console.log(`      ${e.message.split("\n")[0]}`);
    }
}

console.log(`\n${passed}/${cases.length} passed`);
await env.cleanup();
process.exit(passed === cases.length ? 0 : 1);
