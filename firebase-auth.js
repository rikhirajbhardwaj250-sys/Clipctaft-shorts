import { initializeApp } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";
import { getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut, onAuthStateChanged, updateProfile } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";
import { getFirestore, doc, setDoc, getDoc, serverTimestamp, collection, addDoc, getDocs, query, orderBy, limit } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyClH8OuFhp-dG0RkjX67wHr4br90ZwvGYI",
  authDomain: "clipcraft-shorts-ai.firebaseapp.com",
  projectId: "clipcraft-shorts-ai",
  storageBucket: "clipcraft-shorts-ai.firebasestorage.app",
  messagingSenderId: "187819485409",
  appId: "1:187819485409:web:7863532372a5f8e895afa0"
};
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// Wait until Firebase has restored the persisted login session before API calls.
let resolveAuthReady;
window.clipcraftAuthReady = new Promise(resolve => { resolveAuthReady = resolve; });
window.clipcraftGetIdToken = async () => auth.currentUser ? await auth.currentUser.getIdToken(true) : null;
window.clipcraftSaveProject = async project => {
  const user=auth.currentUser;
  if(!user) throw new Error("Please log in to save project history.");
  const ref=await addDoc(collection(db,"users",user.uid,"projects"),{
    name:String(project.name||"Untitled video").slice(0,180),
    style:String(project.style||"Cinematic").slice(0,40),
    date:String(project.date||new Date().toLocaleString()).slice(0,80),
    duration:Number(project.duration)||0,
    title:String(project.title||"Your Short").slice(0,100),
    totalDuration:Number(project.totalDuration)||0,
    createdAt:serverTimestamp()
  });
  return ref.id;
};
window.clipcraftLoadProjects=async()=>{
  const user=auth.currentUser;
  if(!user)return [];
  const q=query(collection(db,"users",user.uid,"projects"),orderBy("createdAt","desc"),limit(20));
  const snap=await getDocs(q);
  return snap.docs.map(d=>({id:d.id,...d.data()}));
};

const $ = id => document.getElementById(id);
let mode = "signup", busy = false;

function showMessage(text, type="") {
  const el = $("authMessage");
  el.textContent = text;
  el.className = "auth-message " + type;
}
function setMode(next) {
  mode = next;
  const signup = mode === "signup";
  $("authHeading").textContent = signup ? "Create your account" : "Welcome back";
  $("authDescription").textContent = signup ? "Sign up to save your creator profile." : "Log in to continue to your studio.";
  $("nameLabel").classList.toggle("hidden", !signup);
  $("nameInput").required = signup;
  $("passwordInput").autocomplete = signup ? "new-password" : "current-password";
  $("authSubmit").textContent = signup ? "Create account" : "Log in";
  $("signupMode").classList.toggle("selected-auth", signup);
  $("loginMode").classList.toggle("selected-auth", !signup);
  showMessage("");
}
$("signupMode").addEventListener("click", () => setMode("signup"));
$("loginMode").addEventListener("click", () => setMode("login"));

$("loginForm").addEventListener("submit", async e => {
  e.preventDefault();
  if (busy) return;
  busy = true;
  $("authSubmit").disabled = true;
  const email = $("emailInput").value.trim().toLowerCase();
  const password = $("passwordInput").value;
  const name = $("nameInput").value.trim();
  showMessage(mode === "signup" ? "Creating account…" : "Signing in…");
  try {
    let user;
    if (mode === "signup") {
      const result = await createUserWithEmailAndPassword(auth, email, password);
      user = result.user;
      if (name) await updateProfile(user, { displayName: name });
      await setDoc(doc(db, "users", user.uid), {
        uid: user.uid, displayName: name || "Creator", email: user.email,
        createdAt: serverTimestamp()
      }, { merge: true });
    } else {
      user = (await signInWithEmailAndPassword(auth, email, password)).user;
      const profileRef = doc(db, "users", user.uid);
      const profile = await getDoc(profileRef);
      if (!profile.exists()) await setDoc(profileRef, {
        uid: user.uid, displayName: user.displayName || "Creator",
        email: user.email, createdAt: serverTimestamp()
      }, { merge: true });
    }
    showMessage(mode === "signup" ? "Account created successfully." : "Login successful.", "success");
  } catch (err) {
    const errors = {
      "auth/email-already-in-use": "Email already registered. Please log in.",
      "auth/invalid-email": "Enter a valid email address.",
      "auth/weak-password": "Password must be at least 6 characters.",
      "auth/invalid-credential": "Email or password is incorrect.",
      "auth/user-not-found": "Account not found. Please sign up.",
      "auth/network-request-failed": "Network error. Check your connection.",
      "auth/too-many-requests": "Too many attempts. Try again later."
    };
    showMessage(errors[err.code] || err.message || "Authentication failed.", "error");
  } finally {
    busy = false;
    $("authSubmit").disabled = false;
  }
});

$("logoutButton").addEventListener("click", async () => {
  try { await signOut(auth); showMessage("You have logged out.", "success"); }
  catch (err) { showMessage(err.message, "error"); }
});

onAuthStateChanged(auth, user => {
  resolveAuthReady(user || null);
  const labels = $("loginForm").querySelectorAll("label");
  if (user) {
    const name = user.displayName || user.email?.split("@")[0] || "Creator";
    $("userName").textContent = name;
    $("logoutButton").classList.remove("hidden");
    $("authSubmit").classList.add("hidden");
    labels.forEach(x => x.classList.add("hidden"));
    $("signupMode").classList.add("hidden");
    $("loginMode").classList.add("hidden");
    $("authHeading").textContent = "You're signed in";
    $("authDescription").textContent = "Your account is connected to Firebase Authentication.";
    showMessage("Signed in as " + (user.email || name), "success");
    if ($("page-login").classList.contains("active")) document.querySelector('[data-page="dashboard"]')?.click();
    window.dispatchEvent(new CustomEvent("clipcraft:authenticated", {detail:{uid:user.uid,email:user.email,displayName:name}}));
  } else {
    $("userName").textContent = "Guest";
    $("logoutButton").classList.add("hidden");
    $("authSubmit").classList.remove("hidden");
    labels.forEach(x => x.classList.remove("hidden"));
    $("signupMode").classList.remove("hidden");
    $("loginMode").classList.remove("hidden");
    setMode("signup");
    window.dispatchEvent(new CustomEvent("clipcraft:unauthenticated"));
  }
});
