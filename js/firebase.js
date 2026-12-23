// js/firebase.js — Conexión compartida con GAC_DASHBOARD + caché persistente offline (Firestore v10)
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import {
    initializeFirestore,
    getFirestore,
    persistentLocalCache,
    persistentMultipleTabManager,
    collection,
    addDoc,
    getDocs,
    query,
    where,
    orderBy,
    limit,
    doc,
    updateDoc,
    setDoc,
    getDoc,
    deleteDoc,
    onSnapshot
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

const firebaseConfig = {
    apiKey: "AIzaSyBzbZkLhqMj5rVizRyGK-Gm5h4eN5mtEkc",
    authDomain: "gac-motor-f5ab1.firebaseapp.com",
    databaseURL: "https://gac-motor-f5ab1-default-rtdb.firebaseio.com",
    projectId: "gac-motor-f5ab1",
    storageBucket: "gac-motor-f5ab1.firebasestorage.app",
    messagingSenderId: "934765637412",
    appId: "1:934765637412:web:3b0d638a8da55fd2eb4db1"
};

const app = initializeApp(firebaseConfig);

let db;
let offlinePersistenceEnabled = false;
try {
    db = initializeFirestore(app, {
        localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() })
    });
    offlinePersistenceEnabled = true;
} catch {
    db = getFirestore(app);
}

export {
    app,
    db,
    offlinePersistenceEnabled,
    collection,
    addDoc,
    getDocs,
    query,
    where,
    orderBy,
    limit,
    doc,
    updateDoc,
    setDoc,
    getDoc,
    deleteDoc,
    onSnapshot
};
