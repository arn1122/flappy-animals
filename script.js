// script.js - Lógica del juego Flappy Animal con animación por frames y mejoras estéticas
// Comentarios explican las partes importantes

// --- Configuración y referencias ---
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const W = canvas.width, H = canvas.height;

// Fondo (suelo) en la parte inferior
const floorHeight = 80;

// --- Jugador (animal) ---
const bird = {
  x: 90,            // posición x fija
  y: H/2,           // posición y dinámica
  radius: 18,       // radio usado para colisiones aproximadas
  vy: 0             // velocidad vertical
};

// Selección de animal desde la pantalla de inicio
let selectedAnimal = null; // 'pig' | 'dog' | 'cat' | 'rabbit'
const menuEl = document.getElementById('menu');
// Elementos para el login
const loginModal = document.getElementById('loginModal');
const loginError = document.getElementById('loginError');
const greetingEl = document.getElementById('greeting');

// Mostrar/ocultar modal (Google-only login)
function showLogin(){ loginModal.classList.remove('hidden'); }
function hideLogin(){ loginModal.classList.add('hidden'); }

// Mostrar modal por defecto hasta que onAuthStateChanged lo oculte
showLogin();

// Aviso si se sirve desde file://
if(location.protocol === 'file:' || window.origin === 'null'){
  loginError.textContent = 'Aviso: estás abriendo el archivo directamente (file://). Para iniciar sesión con Google debes servir la página por HTTP (ej. Live Server en VS Code o "python -m http.server").';
  showLogin();
}

// --- Firebase modular (v12) Google Sign-In ---
// Usamos los módulos CDN. Requiere que el script se cargue como type="module" (ya en index.html).
let firebaseEnabled = false;
let auth = null;
let db = null;
let firebaseSignOutFn = null; // referencia a la función signOut si está disponible
let authUser = null; // objeto User de Firebase cuando hay sesión
try{
  // Import dinámico desde CDN modular (incluye Firestore)
  const [{ initializeApp }, { getAuth, GoogleAuthProvider, signInWithPopup, onAuthStateChanged, signOut }, { getFirestore, doc, getDoc, setDoc, collection, query, orderBy, limit, getDocs }] = await Promise.all([
    import('https://www.gstatic.com/firebasejs/12.12.1/firebase-app.js'),
    import('https://www.gstatic.com/firebasejs/12.12.1/firebase-auth.js'),
    import('https://www.gstatic.com/firebasejs/12.12.1/firebase-firestore.js')
  ]);

  const firebaseConfig = {
    apiKey: "AIzaSyBF9A_JrZeTIYRgYN_OOsukAPZ0UORC4Fw",
    authDomain: "juego-8d63e.firebaseapp.com",
    projectId: "juego-8d63e",
    storageBucket: "juego-8d63e.firebasestorage.app",
    messagingSenderId: "684987117843",
    appId: "1:684987117843:web:7f37233256435fa5e72ae6",
    measurementId: "G-VD4PVFSQF5"
  };

  // Debug: exponer config y origin en consola para ayudar a diagnosticar CONFIGURATION_NOT_FOUND
  console.log('Firebase config (used):', firebaseConfig);
  console.log('Location origin:', location.origin);

  const app = initializeApp(firebaseConfig);
  auth = getAuth(app);
  db = getFirestore(app);
  firebaseEnabled = true;
  firebaseSignOutFn = signOut; // guardar referencia para uso fuera del try-block si es necesario

  // --- Leaderboard: obtener top N desde Firestore ---
  async function fetchTopHighscores(limitN = 10){
    console.log('fetchTopHighscores: db available?', !!db, 'limit', limitN);
    if(db){
      try{
        const col = collection(db, 'highscores');
        const q = query(col, orderBy('score', 'desc'), limit(limitN));
        const snaps = await getDocs(q);
        const list = [];
        snaps.forEach(s => { const d = s.data(); list.push({ uid: s.id, name: d.name || 'Anónimo', score: d.score || 0 }); });
        console.log('fetchTopHighscores: got', list.length, 'entries from Firestore');
        return list;
      }catch(e){ console.warn('fetchTopHighscores error (Firestore)', e); }
    }

    // Fallback a localStorage (si Firestore no está disponible o falla)
    try{
      const key = 'flappy_highscores';
      const raw = localStorage.getItem(key);
      if(!raw) return [];
      const store = JSON.parse(raw);
  const list = Object.keys(store).map(uid => ({ uid, name: (store[uid] && store[uid].name) || 'Local', score: (store[uid] && store[uid].score) || store[uid] }));
      // ordenar desc y limitar
      list.sort((a,b) => b.score - a.score);
      const limited = list.slice(0, limitN);
      console.log('fetchTopHighscores: got', limited.length, 'entries from localStorage');
      return limited;
    }catch(e){ console.warn('fetchTopHighscores error (localStorage)', e); return []; }
  }

  // Función para renderizar en el modal
  function renderLeaderboard(list){
    const ol = document.getElementById('leaderboardList'); if(!ol) return;
    ol.innerHTML = '';
    if(!list || list.length === 0){ ol.innerHTML = '<li>No hay puntuaciones aún.</li>'; return; }
    for(const item of list){
      const li = document.createElement('li');
      li.textContent = `${item.name} — ${item.score}`;
      ol.appendChild(li);
    }
  }

  // UI botones: mostrar/ocultar modal y actualizar
  const leaderboardBtn = document.getElementById('leaderboardBtn');
  const leaderboardModal = document.getElementById('leaderboardModal');
  const refreshBtn = document.getElementById('refreshLeaderboard');
  const closeLbBtn = document.getElementById('closeLeaderboard');
  if(leaderboardBtn){
    leaderboardBtn.addEventListener('click', async () => {
      if(!authUser){ showLogin(); loginError.textContent = 'Inicia sesión para ver el ranking.'; return; }
      leaderboardModal.classList.remove('hidden');
      const list = await fetchTopHighscores(20);
      renderLeaderboard(list);
    });
  }
  if(refreshBtn){ refreshBtn.addEventListener('click', async () => { refreshBtn.disabled = true; const list = await fetchTopHighscores(20); renderLeaderboard(list); refreshBtn.disabled = false; }); }
  if(closeLbBtn){ closeLbBtn.addEventListener('click', () => { leaderboardModal.classList.add('hidden'); }); }

  // Mostrar botón de leaderboard cuando haya auth
  function updateAuthUIForLeaderboard(user){
    const lb = document.getElementById('leaderboardBtn');
    if(!lb) return;
    if(user) lb.classList.remove('hidden'); else lb.classList.add('hidden');
  }

  // Observador de estado de sesión
  onAuthStateChanged(auth, user => {
    authUser = user || null;
    if(user){
      const name = user.displayName || user.email || user.uid;
      greetingEl.textContent = 'Hola, ' + name + '! Elige un animal para empezar.';
      hideLogin();
      // mostrar botón cerrar sesión
      const signOutBtn = document.getElementById('signOutBtn'); if(signOutBtn) signOutBtn.classList.remove('hidden');
    } else {
      showLogin();
      const signOutBtn = document.getElementById('signOutBtn'); if(signOutBtn) signOutBtn.classList.add('hidden');
    }
  });

  // Conectar el botón Google (si existe)
  const googleBtn = document.getElementById('googleSign');
  if(googleBtn){
    googleBtn.addEventListener('click', async () => {
      loginError.textContent = '';
      console.log('Google Sign-In button clicked');
      if(location.protocol === 'file:' || window.origin === 'null'){
        loginError.textContent = 'No se puede usar Google Sign-In desde file://. Usa Live Server o sirve la carpeta por HTTP.';
        return;
      }
      if(!firebaseEnabled){ loginError.textContent = 'Firebase no está disponible.'; return; }
      try{
        loginError.textContent = 'Abriendo ventana de Google...';
        // Intento rápido de abrir una ventana de prueba para detectar bloqueadores de popup
        let popupTest = null;
        try{
          popupTest = window.open('about:blank', '_blank', 'width=200,height=200');
          if(!popupTest){
            loginError.textContent = 'El navegador está bloqueando ventanas emergentes. Permite popups para este sitio y vuelve a intentarlo.';
            return;
          }
          // cerrar inmediatamente la ventana de prueba
          popupTest.close();
        }catch(e){
          console.warn('popup test failed', e);
          loginError.textContent = 'No se pudo abrir una ventana de prueba (posible bloqueo). Permite popups.';
          return;
        }

        const provider = new GoogleAuthProvider();
        await signInWithPopup(auth, provider);
      }catch(err){
        console.error('signInWithPopup error', err);
        const code = err && err.code ? err.code : '';
        // Si detectamos CONFIGURATION_NOT_FOUND, añadir información útil en el modal
        if(code === 'auth/configuration-not-found' || (err && err.message && err.message.includes('CONFIGURATION_NOT_FOUND'))){
          console.error('CONFIGURATION_NOT_FOUND details:', err);
          loginError.textContent = 'CONFIGURATION_NOT_FOUND: verifica que el proveedor Google está ENABLE en Firebase y que el dominio ' + location.origin + ' está en Authorized domains. Revisa la consola para más info.';
          return;
        }
        if(code.includes('popup-blocked') || /popup/i.test(err && err.message || '')){
          loginError.textContent = 'El navegador bloqueó la ventana emergente. Permite popups para este sitio o intenta con otro navegador.';
        } else if(code.includes('unauthorized-domain') || /unauthorized/i.test(err && err.message || '')){
          loginError.textContent = 'Dominio no autorizado en Firebase. Asegúrate de añadir "localhost" en la configuración de dominios autorizados del proyecto en Firebase Console.';
        } else {
          loginError.textContent = err && err.message ? err.message : 'Error en autenticación con Google. Mira la consola para más detalle.';
        }
      }
    });
  }

  // Funciones Firestore/Highscore
  async function getHighscoreForUid(uid){
    if(!db || !uid) return 0;
    try{
      const docRef = doc(db, 'highscores', uid);
      const snap = await getDoc(docRef);
      return snap.exists() ? (snap.data().score || 0) : 0;
    }catch(e){ console.warn('getHighscore error', e); return 0; }
  }
  async function saveHighscoreIfBetter(uid, name, newScore){
    if(!uid) return { updated:false, previous:0 };
    // Si Firestore está disponible, usarla
    if(db){
      try{
        const prev = await getHighscoreForUid(uid);
        if(newScore > prev){
            await setDoc(doc(db, 'highscores', uid), { score: newScore, name: name || null, updated: Date.now() });
            console.log('saveHighscoreIfBetter: Firestore updated for', uid, 'prev', prev, '->', newScore);
            return { updated:true, previous: prev };
        }
          console.log('saveHighscoreIfBetter: not updated (not better). uid', uid, 'prev', prev, 'new', newScore);
          return { updated:false, previous: prev };
      }catch(e){ console.warn('saveHighscore error', e); }
    }
    // Fallback localStorage por si Firestore no funciona
    try{
      const key = 'flappy_highscores';
      const raw = localStorage.getItem(key); const store = raw ? JSON.parse(raw) : {};
      const prev = store[uid] ? (store[uid].score || 0) : 0;
  if(newScore > prev){ store[uid] = { score: newScore, name: name || 'Local' }; localStorage.setItem(key, JSON.stringify(store)); console.log('saveHighscoreIfBetter: localStorage updated for', uid, '->', newScore); return { updated:true, previous: prev }; }
      return { updated:false, previous: prev };
    }catch(e){ console.warn('local highscore error', e); return { updated:false, previous:0 }; }
  }

  // Exponer funciones mínimas al scope superior (si es necesario más adelante)
  window.__flappy_getHighscoreForUid = getHighscoreForUid;
  window.__flappy_saveHighscoreIfBetter = saveHighscoreIfBetter;
  // Alinear UI inicial del leaderboard con el estado actual de auth
  try{ if(typeof updateAuthUIForLeaderboard === 'function') updateAuthUIForLeaderboard(authUser); }catch(e){ /* noop */ }

}catch(err){
  console.warn('Firebase modular init error', err);
  // Mensaje más informativo
  if(location.protocol === 'file:' || window.origin === 'null'){
    loginError.textContent = 'No se pudo inicializar Firebase. Estás en file:// — sirve la página por HTTP (Live Server) y añade localhost en dominios autorizados de Firebase.';
  } else {
    loginError.textContent = 'No se pudo inicializar Firebase (revisa consola).';
  }
}

// Cargar imágenes para los animales (frames para animación)
const images = {
  pig: [new Image(), new Image(), new Image()],
  dog: [new Image(), new Image(), new Image()],
  cat: [new Image(), new Image(), new Image()],
  rabbit: [new Image(), new Image()]
};
images.pig[0].src = 'imagen/pig.svg'; images.pig[1].src = 'imagen/pig2.svg'; images.pig[2].src = 'imagen/pig3.svg';
images.dog[0].src = 'imagen/dog.svg'; images.dog[1].src = 'imagen/dog2.svg'; images.dog[2].src = 'imagen/dog3.svg';
images.cat[0].src = 'imagen/cat.svg'; images.cat[1].src = 'imagen/cat2.svg'; images.cat[2].src = 'imagen/cat3.svg';
images.rabbit[0].src = 'imagen/rabbit.svg'; images.rabbit[1].src = 'imagen/rabbit2.svg';

// Nota: dibujaremos las tuberías como bloques verdes sólidos (sin imagen)

// Animación: frame index y tiempo
let animFrame = 0; // índice de frame (se usa módulo según número de frames de cada animal)
let animTimer = 0; // contador para alternar
const ANIM_INTERVAL = 8; // frames entre cambios de imagen (ajustable) - más rápido

// Física
const GRAVITY = 0.45;   // gravedad constante (pixel/frame^2)
const JUMP = -8.5;      // impulso al presionar espacio

// --- Obstáculos (tubos) ---
const pipes = [];       // array con tubos activos
const PIPE_W = 70;     // ancho de cada tubo
const GAP = 150;       // hueco entre tubo superior e inferior
const PIPE_SPEED = 2.6;// velocidad a la izquierda
const SPAWN_EVERY = 90;// frames entre nuevos tubos

// Estado del juego
let frame = 0;
let score = 0;
let playing = true;
let started = false; // indica si la partida ha comenzado (evita que la física se ejecute antes de empezar)

// --- Funciones auxiliares ---
function resetGame(){
  // Reinicia estado para comenzar otra partida
  bird.y = H/2; bird.vy = 0;
  pipes.length = 0; frame = 0; score = 0; playing = true;
  started = false;
}

function spawnPipe(){
  // Genera un tubo con altura superior aleatoria
  const minTop = 40;
  const maxTop = H - floorHeight - GAP - 60;
  const top = minTop + Math.random() * (maxTop - minTop);
  pipes.push({ x: W, top: top, passed: false });
}

// Comprueba colisión círculo-rectángulo aproximada
function circleRectCollision(cx, cy, r, rx, ry, rw, rh){
  // Encuentra punto más cercano en rectángulo al centro del círculo
  const closestX = Math.max(rx, Math.min(cx, rx + rw));
  const closestY = Math.max(ry, Math.min(cy, ry + rh));
  const dx = cx - closestX; const dy = cy - closestY;
  return (dx*dx + dy*dy) < (r*r);
}

// --- Update (física + lógica) ---
function update(){
  if(!playing) return; // si no está en juego, no actualizar física
  if(!started) return; // si la partida no ha comenzado, no actualizar física ni generar tubos

  // Aplicar gravedad y actualizar posición
  bird.vy += GRAVITY;
  bird.y += bird.vy;

  // Colisión con suelo
  if(bird.y + bird.radius > H - floorHeight){
    bird.y = H - floorHeight - bird.radius;
    playing = false; // perder
    // guardar highscore si corresponde
    handleGameOverSave();
    return;
  }

  // Generar tubos periódicamente
  if(frame % SPAWN_EVERY === 0) spawnPipe();

  // Mover tubos y comprobar si se cuentan puntos o se eliminan
  for(let i = pipes.length - 1; i >= 0; i--){
    const p = pipes[i];
    p.x -= PIPE_SPEED;

    // Si pasa al pájaro, sumar punto (solo una vez)
    if(!p.passed && p.x + PIPE_W < bird.x - bird.radius){ p.passed = true; score++; }

    // Eliminar tubos fuera de pantalla
    if(p.x + PIPE_W < 0) pipes.splice(i,1);
  }

  // Comprobar colisiones con cada tubo (superior e inferior)
  for(const p of pipes){
    const topRect = { x: p.x, y: 0, w: PIPE_W, h: p.top };
    const bottomRect = { x: p.x, y: p.top + GAP, w: PIPE_W, h: H - (p.top + GAP) - floorHeight };
    if(circleRectCollision(bird.x, bird.y, bird.radius, topRect.x, topRect.y, topRect.w, topRect.h) ||
       circleRectCollision(bird.x, bird.y, bird.radius, bottomRect.x, bottomRect.y, bottomRect.w, bottomRect.h)){
      playing = false; // pérdida por colisión
      // guardar highscore
      handleGameOverSave();
      return;
    }
  }

  frame++;
}

// --- Render (dibujado) ---
function drawBird(){
  // Si existe imagen para el animal y está cargada, dibujarla centrada en bird.x,bird.y
  if(selectedAnimal && images[selectedAnimal]){
    const arr = images[selectedAnimal];
    if(arr && arr.length){
      const idx = arr.length === 1 ? 0 : animFrame % arr.length;
      const img = arr[idx];
      if(img && img.complete){
        // sombra bajo el animal
        const shadowW = bird.radius * 2.2;
        const shadowH = bird.radius * 0.7;
        ctx.fillStyle = 'rgba(0,0,0,0.25)';
        ctx.beginPath(); ctx.ellipse(bird.x, (bird.y + bird.radius + 6), shadowW, shadowH, 0, 0, Math.PI*2); ctx.fill();

        // cálculo de rotación según velocidad vertical
        const angle = Math.max(-0.8, Math.min(0.8, bird.vy / 12));
        const targetW = bird.radius * 2.8;
        const targetH = bird.radius * 2.8;
        ctx.save();
        ctx.translate(bird.x, bird.y);
        ctx.rotate(angle);
        ctx.drawImage(img, -targetW/2, -targetH/2, targetW, targetH);
        ctx.restore();
        return;
      }
    }
  }
  // fallback: círculo simple
  ctx.fillStyle = '#FFD166'; ctx.beginPath(); ctx.arc(bird.x, bird.y, bird.radius, 0, Math.PI*2); ctx.fill();
  ctx.fillStyle = '#000'; ctx.beginPath(); ctx.arc(bird.x+6, bird.y-6, 3, 0, Math.PI*2); ctx.fill();
}

function drawPipe(p){
  const bottomY = p.top + GAP;
  // dibujar bloque verde sólido superior
  ctx.fillStyle = '#3b973b';
  ctx.fillRect(p.x, 0, PIPE_W, p.top);
  // borde oscuro
  ctx.strokeStyle = '#2f6b2f'; ctx.lineWidth = 2;
  ctx.strokeRect(p.x, 0, PIPE_W, p.top);

  // dibujar bloque verde sólido inferior
  ctx.fillStyle = '#3b973b';
  ctx.fillRect(p.x, bottomY, PIPE_W, H - bottomY - floorHeight);
  ctx.strokeStyle = '#2f6b2f'; ctx.lineWidth = 2;
  ctx.strokeRect(p.x, bottomY, PIPE_W, H - bottomY - floorHeight);
}

// Dibujar una nube simple (canvas)
function drawCloud(x,y,scale=1){
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.beginPath();
  ctx.ellipse(x, y, 36*scale, 22*scale, 0, 0, Math.PI*2);
  ctx.ellipse(x+26*scale, y-6*scale, 24*scale, 18*scale, 0, 0, Math.PI*2);
  ctx.ellipse(x-26*scale, y-6*scale, 24*scale, 18*scale, 0, 0, Math.PI*2);
  ctx.fill();
}

function draw(){
  // fondo claro
  ctx.clearRect(0,0,W,H);

  // nubes de fondo en movimiento (estética)
  drawCloud((80 + (frame*0.6)) % (W+200) - 100, 80, 1.0);
  drawCloud((220 + (frame*0.4)) % (W+260) - 130, 120, 0.8);
  drawCloud((380 + (frame*0.25)) % (W+300) - 150, 60, 0.9);

  // dibujar pipes
  for(const p of pipes) drawPipe(p);

  // suelo
  ctx.fillStyle = '#8b5a2b'; ctx.fillRect(0, H - floorHeight, W, floorHeight);


  // bobbing (si aún no ha empezado, mover ligeramente el bird)
  if(!started){
    const bob = Math.sin(frame/12) * 6;
    bird.y = H/2 + bob;
  }

  // actualizar animación de frame (variable según cuántos frames tenga el animal)
  animTimer++; if(animTimer >= ANIM_INTERVAL){ animTimer = 0; animFrame = animFrame + 1; }

  // pájaro
  drawBird();

  // puntuación en pantalla
  ctx.fillStyle = '#fff'; ctx.font = '36px sans-serif'; ctx.fillText(score, 20, 50);

  // si perdió, reiniciar automáticamente después de mostrar breve mensaje
  if(!playing){
    // Mostrar overlay oscuro
    ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(0,0,W,H);
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.font = '48px sans-serif'; ctx.fillText('Game Over', W/2, H/2 - 10);
    ctx.font = '18px sans-serif'; ctx.fillText('Pulsa Jugar de nuevo o Ver ranking', W/2, H/2 + 22);
    ctx.textAlign = 'start';
    // Mostrar panel HTML de Game Over y rellenar puntuación
    const gameOverPanel = document.getElementById('gameOverPanel');
    const finalScoreText = document.getElementById('finalScoreText');
    if(finalScoreText) finalScoreText.textContent = 'Tu puntuación: ' + score;
    if(gameOverPanel) gameOverPanel.classList.remove('hidden');
    // No reiniciamos automáticamente: esperar a que el jugador pulse Jugar de nuevo
  }
}

// --- Bucle principal ---
function loop(){ update(); draw(); requestAnimationFrame(loop); }
requestAnimationFrame(loop);

// --- Controles: saltar con barra espaciadora ---
document.addEventListener('keydown', e => {
  if(e.code === 'Space'){
    e.preventDefault();
    // Si no está jugando, ignorar hasta que resetGame reestablezca playing
    if(!playing) return;
    if(!selectedAnimal) return; // no iniciar si no hay selección
    if(!started){
      // iniciar partida al primer Space
      started = true;
      bird.vy = JUMP; // dar un primer impulso
      return;
    }
    // partida ya iniciada: salto normal
    bird.vy = JUMP;
  }
});

// También permitir click/touch para saltar
canvas.addEventListener('mousedown', () => {
  if(!playing) return;
  if(!selectedAnimal) return;
  if(!started){ started = true; bird.vy = JUMP; return; }
  bird.vy = JUMP;
});
canvas.addEventListener('touchstart', (e) => { e.preventDefault(); if(!playing) return; if(!selectedAnimal) return; if(!started){ started = true; bird.vy = JUMP; return; } bird.vy = JUMP; }, {passive:false});

// --- Manejo del menú: selección de animal ---
document.querySelectorAll('.choice').forEach(btn => {
  btn.addEventListener('click', () => {
    // solo permitir elegir si se ha iniciado sesión con Google
    if(!authUser){ showLogin(); loginError.textContent = 'Debes iniciar sesión con Google para jugar.'; return; }
    selectedAnimal = btn.dataset.animal;
    // ocultar el menú para mostrar solo canvas
    menuEl.style.display = 'none';
    // reiniciar y empezar
    resetGame();
  });
});

// Manejar cierre de sesión (botón)
const signOutBtn = document.getElementById('signOutBtn');
if(signOutBtn){
  signOutBtn.addEventListener('click', async () => {
    // Si tenemos Firebase auth, usarla
    if(typeof firebaseSignOutFn === 'function' && auth){
      try{ await firebaseSignOutFn(auth); }catch(e){ console.warn('signOut error', e); }
    }
    // limpiar estado local
    loggedInUser = null; authUser = null;
    greetingEl.textContent = '';
    // mostrar modal para login
    showLogin();
    // mostrar menú otra vez
    menuEl.style.display = 'block';
    signOutBtn.classList.add('hidden');
  });
}

// --- Game Over panel buttons ---
const playAgainBtn = document.getElementById('playAgainBtn');
const viewRankingAfterDeathBtn = document.getElementById('viewRankingAfterDeath');
if(playAgainBtn){
  playAgainBtn.addEventListener('click', () => {
    const gameOverPanel = document.getElementById('gameOverPanel'); if(gameOverPanel) gameOverPanel.classList.add('hidden');
    // Reiniciar estado y ocultar leaderboard si está abierto
    resetGame();
    const leaderboardModal = document.getElementById('leaderboardModal'); if(leaderboardModal) leaderboardModal.classList.add('hidden');
  });
}
if(viewRankingAfterDeathBtn){
  viewRankingAfterDeathBtn.addEventListener('click', async () => {
    const gameOverPanel = document.getElementById('gameOverPanel'); if(gameOverPanel) gameOverPanel.classList.add('hidden');
    const leaderboardModal = document.getElementById('leaderboardModal'); if(leaderboardModal) leaderboardModal.classList.remove('hidden');
    // cargar ranking
    if(typeof fetchTopHighscores === 'function'){
      const list = await fetchTopHighscores(20);
      renderLeaderboard(list);
    }
  });
}

// Guardado de highscore al terminar la partida
async function handleGameOverSave(){
  // si puntaje es 0 no hace falta
  if(score <= 0) return;
  // solo guardar si el usuario está autenticado con Firebase (Google)
  if(!authUser) { console.log('No hay usuario autenticado, no se guarda highscore.'); return; }
  const uid = authUser.uid;
  const name = authUser.displayName || authUser.email || null;
  try{
    if(window.__flappy_saveHighscoreIfBetter){
      const res = await window.__flappy_saveHighscoreIfBetter(uid, name, score);
      if(res && res.updated){ console.log('Highscore actualizado (previo):', res.previous, '->', score); }
    }
  }catch(e){ console.warn('handleGameOverSave error', e); }
}

// Comentario final: este archivo implementa un Flappy Animal con animación por frames y mejoras estéticas.
// Organización: configuración, carga de imágenes, físicas, update, draw, controles.
