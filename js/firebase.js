// Liga o Firebase uma vez só. Sem firebaseConfig, devolve null (modo teste).
import { firebaseConfig } from "./config.js";

const SDK = "https://www.gstatic.com/firebasejs/10.12.2";
let pronto = null;

export const modoTeste = !firebaseConfig;

export function firebase() {
  if (modoTeste) return Promise.resolve(null);
  pronto ??= (async () => {
    // As três partes baixam ao mesmo tempo (uma depois da outra deixava a tela lenta para abrir).
    const [{ initializeApp }, fs, auth] = await Promise.all([import(`${SDK}/firebase-app.js`), import(`${SDK}/firebase-firestore.js`), import(`${SDK}/firebase-auth.js`)]);
    const app = initializeApp(firebaseConfig);
    // Detecta sozinho quando a rede do celular precisa de long polling (mais rápido que forçar sempre).
    let db;
    try { db = fs.initializeFirestore(app, { experimentalAutoDetectLongPolling: true }); } catch { db = fs.getFirestore(app); }
    return { fs, db, auth, conta: auth.getAuth(app), app };
  })();
  return pronto;
}
