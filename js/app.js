// js/app.js — Orquestador de DMS-GAC Móvil (Onboarding iOS/Android, Acceso Personalizado, Sync Realtime & Router por Perfil)
import { db, collection, onSnapshot } from './firebase.js';
import {
    cargarConfigPersonal, suscribirConfigPersonal, mostrarToast,
    abrirHoja, cerrarHoja, escapeHTML, hoyISO, ESTATUS_ABIERTOS_TALLER,
    proximoDiaLaboralISO
} from './core.js';

import { renderLiderView } from './views/lider.js';
import { renderCitasView } from './views/citas.js';
import { renderAsesorView } from './views/asesor.js';
import { renderRefaccionesView } from './views/refacciones.js';
import { renderTecnicoView } from './views/tecnico.js';

// ================= ESTADO GLOBAL COMPARTIDO =================
export const state = {
    rol: '',                // 'LIDER' | 'CITAS' | 'ASESOR' | 'REFACCIONES' | 'TECNICO'
    moduloActivo: '',       // Permite al Líder operar temporalmente otro módulo
    tab: '',
    usuario: '',
    esClavePersonal: false,
    bahia: 'Bahía 1',
    marca: 'GLOBAL',
    marcaFija: false,       // true para CITASGAC / CITASGWM
    soloMiasAsesor: false,
    soloMiasTecnico: false,
    citas: [],
    kpiTaller: [],
    presupuestos: [],
    ventasPerdidas: [],
    personal: { asesores: [], tecnicos: [], rangoIdealCitas: { min: 4, max: 10 }, metaNoShowPct: 5 },
    online: navigator.onLine
};

let deferredInstallPrompt = null;
let unsubs = [];
let timerLiveRelojes = null;

// ================= DETECCIÓN DE DISPOSITIVO E INSTALACIÓN PWA =================
const ua = navigator.userAgent || '';
const isIOS = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isSafari = isIOS && /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|FBAN|FBAV|WhatsApp/i.test(ua);
const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;

if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('/sw.js').catch(() => {});
    });
}

window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    document.getElementById('btnNativeInstall')?.classList.remove('oculto');
    if (!isStandalone) document.getElementById('btnInstallTop')?.classList.remove('oculto');
});

window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    localStorage.setItem('dms_install_seen', '1');
    document.getElementById('btnNativeInstall')?.classList.add('oculto');
    document.getElementById('btnInstallTop')?.classList.add('oculto');
    mostrarToast('✓ App instalada en tu celular', 'ok');
});

function actualizarEstadoRed() {
    state.online = navigator.onLine;
    const pill = document.getElementById('netStatusPill');
    if (!pill) return;
    if (state.online) {
        pill.textContent = '🟢 En línea';
        pill.classList.remove('offline');
    } else {
        pill.textContent = '🟡 Sin señal · caché local';
        pill.classList.add('offline');
    }
}
window.addEventListener('online', () => { actualizarEstadoRed(); mostrarToast('🟢 Señal recuperada · sincronizando', 'ok'); });
window.addEventListener('offline', () => { actualizarEstadoRed(); mostrarToast('🟡 Sin señal · cambios se guardarán al volver', ''); });

// ================= CONTROL DE PANTALLAS =================
function mostrarPantalla(id) {
    ['screen-install', 'screen-login', 'screen-app'].forEach(s => {
        document.getElementById(s)?.classList.toggle('oculto', s !== id);
    });
}

function seleccionarGuiaOS(os) {
    document.getElementById('tabOsAndroid').classList.toggle('activa', os === 'android');
    document.getElementById('tabOsIos').classList.toggle('activa', os === 'ios');
    document.getElementById('guideAndroid').classList.toggle('oculto', os !== 'android');
    document.getElementById('guideIos').classList.toggle('oculto', os !== 'ios');
    if (os === 'ios') {
        document.getElementById('iosNotSafariWarn').classList.toggle('oculto', isSafari || !isIOS);
    }
}

document.getElementById('tabOsAndroid').addEventListener('click', () => seleccionarGuiaOS('android'));
document.getElementById('tabOsIos').addEventListener('click', () => seleccionarGuiaOS('ios'));

async function dispararInstalacionNativa() {
    if (deferredInstallPrompt) {
        deferredInstallPrompt.prompt();
        const choice = await deferredInstallPrompt.userChoice;
        if (choice?.outcome === 'accepted') {
            localStorage.setItem('dms_install_seen', '1');
        }
        deferredInstallPrompt = null;
    } else {
        mostrarPantalla('screen-install');
        seleccionarGuiaOS(isIOS ? 'ios' : 'android');
    }
}

document.getElementById('btnNativeInstall').addEventListener('click', dispararInstalacionNativa);
document.getElementById('btnInstallTop').addEventListener('click', dispararInstalacionNativa);

document.getElementById('btnContinuarLogin').addEventListener('click', () => {
    localStorage.setItem('dms_install_seen', '1');
    if (state.rol) {
        mostrarPantalla('screen-app');
    } else {
        mostrarPantalla('screen-login');
        setTimeout(() => document.getElementById('pinInput')?.focus(), 80);
    }
});

document.getElementById('btnVerGuiaInstalacion').addEventListener('click', () => {
    seleccionarGuiaOS(isIOS ? 'ios' : 'android');
    mostrarPantalla('screen-install');
});

// ================= CIERRE DE HOJA INFERIOR =================
document.getElementById('btnCloseSheet').addEventListener('click', cerrarHoja);
document.getElementById('sheetModal').addEventListener('click', (e) => {
    if (e.target.id === 'sheetModal') cerrarHoja();
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') cerrarHoja(); });

// ================= LOGIN PERSONALIZADO =================
const pinInput = document.getElementById('pinInput');
const btnEntrar = document.getElementById('btnEntrar');
const loginError = document.getElementById('loginError');

function mostrarErrorLogin(msg) {
    loginError.textContent = msg || '⚠️ Clave no reconocida. Verifica con tu Líder.';
    loginError.classList.remove('oculto');
    setTimeout(() => loginError.classList.add('oculto'), 3500);
}

function guardarSesion(ses) {
    localStorage.setItem('dms_rol', ses.rol);
    localStorage.setItem('dms_usuario', ses.usuario || '');
    localStorage.setItem('dms_marca', ses.marca || 'GLOBAL');
    localStorage.setItem('dms_marca_fija', ses.marcaFija ? '1' : '0');
    localStorage.setItem('dms_personal', ses.esClavePersonal ? '1' : '0');
    localStorage.setItem('dms_bahia', ses.bahia || 'Bahía 1');
}

function cargarSesionGuardada() {
    const rawRol = localStorage.getItem('dms_rol');
    if (!rawRol) return null;
    const rol = rawRol === 'MAIN' ? 'LIDER' : rawRol;
    if (!['LIDER', 'CITAS', 'ASESOR', 'REFACCIONES', 'TECNICO'].includes(rol)) return null;
    return {
        rol,
        usuario: localStorage.getItem('dms_usuario') || '',
        marca: localStorage.getItem('dms_marca') || 'GLOBAL',
        marcaFija: localStorage.getItem('dms_marca_fija') === '1',
        esClavePersonal: localStorage.getItem('dms_personal') === '1',
        bahia: localStorage.getItem('dms_bahia') || 'Bahía 1'
    };
}

async function iniciarConClave() {
    const code = (pinInput.value || '').toUpperCase().trim();
    if (!code) { pinInput.focus(); return; }

    btnEntrar.disabled = true;
    btnEntrar.textContent = 'Validando...';

    try {
        let ses = null;

        if (code === 'LIDER' || code === 'MAIN' || code === '0520' || code === 'ADMIN') {
            ses = { rol: 'LIDER', usuario: 'Líder Postventa', marca: 'GLOBAL', marcaFija: false, esClavePersonal: false };
        } else if (code === 'CITAS' || code === 'CITASGAC' || code === 'CITASGWM') {
            const marca = code === 'CITASGAC' ? 'GAC' : (code === 'CITASGWM' ? 'GWM' : 'GLOBAL');
            ses = {
                rol: 'CITAS',
                usuario: marca === 'GLOBAL' ? 'Control de Citas' : `Citas ${marca}`,
                marca,
                marcaFija: marca !== 'GLOBAL',
                esClavePersonal: false
            };
        } else if (code === 'REF' || code === 'REFACCIONES') {
            ses = { rol: 'REFACCIONES', usuario: 'Refacciones', marca: 'GLOBAL', marcaFija: false, esClavePersonal: false };
        } else if (code === 'ASESOR') {
            ses = { rol: 'ASESOR', usuario: 'Asesor de Servicio', marca: 'GLOBAL', marcaFija: false, esClavePersonal: false };
        } else if (code === 'TECNICO') {
            ses = { rol: 'TECNICO', usuario: '', marca: 'GLOBAL', marcaFija: false, esClavePersonal: false };
        } else {
            const cfg = await cargarConfigPersonal();
            const ase = (cfg.asesores || []).find(a => a.activo !== false && String(a.clave || '').toUpperCase().trim() === code);
            if (ase) {
                ses = { rol: 'ASESOR', usuario: ase.nombre, marca: 'GLOBAL', marcaFija: false, esClavePersonal: true };
            } else {
                const tec = (cfg.tecnicos || []).find(t => t.activo !== false && String(t.clave || '').toUpperCase().trim() === code);
                if (tec) {
                    ses = { rol: 'TECNICO', usuario: tec.nombre, marca: 'GLOBAL', marcaFija: false, esClavePersonal: true, bahia: tec.bahia || 'Bahía 1' };
                }
            }
        }

        if (!ses) {
            mostrarErrorLogin('⚠️ Clave no reconocida. Verifica con tu Líder.');
            pinInput.value = '';
            pinInput.focus();
            return;
        }

        guardarSesion(ses);
        pinInput.value = '';
        arrancarAplicacion(ses);
    } catch (err) {
        console.error(err);
        mostrarErrorLogin('⚠️ Sin conexión para validar clave personal.');
    } finally {
        btnEntrar.disabled = false;
        btnEntrar.textContent = 'Ingresar a mi Perfil';
    }
}

btnEntrar.addEventListener('click', iniciarConClave);
pinInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') iniciarConClave(); });

// ================= PERFIL, CAMBIO DE MARCA Y MENÚ USUARIO =================
const TABS_POR_MODULO = {
    LIDER: [
        { id: 'pulso', ico: '📊', lbl: 'Pulso' },
        { id: 'ordenes', ico: '📋', lbl: 'Órdenes' },
        { id: 'equipo', ico: '👥', lbl: 'Equipo' },
        { id: 'operar', ico: '⚡', lbl: 'Operar' }
    ],
    CITAS: [
        { id: 'nueva', ico: '➕', lbl: 'Agendar' },
        { id: 'confirmar', ico: '✅', lbl: 'Confirm.' },
        { id: 'agenda', ico: '📅', lbl: 'Agenda' },
        { id: 'prepick', ico: '📋', lbl: 'Pre-pick' },
        { id: 'rescate', ico: '🔄', lbl: 'Rescate' }
    ],
    ASESOR: [
        { id: 'recepcion', ico: '🚗', lbl: 'Recepción' },
        { id: 'ordenes', ico: '📋', lbl: 'Órdenes' },
        { id: 'sincita', ico: '⚡', lbl: 'Sin Cita' },
        { id: 'vp', ico: '📉', lbl: 'VP' }
    ],
    REFACCIONES: [
        { id: 'prepick', ico: '📦', lbl: 'Pre-pick' },
        { id: 'presupuestos', ico: '💸', lbl: 'Presup.' },
        { id: 'piezas', ico: '🔧', lbl: 'En Espera' },
        { id: 'vp', ico: '📉', lbl: 'VP' }
    ],
    TECNICO: [
        { id: 'bahia', ico: '🔧', lbl: 'Bahía' },
        { id: 'hoy', ico: '✅', lbl: 'Hoy' }
    ]
};

const TITULO_MODULO = {
    LIDER: '👑 Líder Postventa',
    CITAS: '📅 Control de Citas',
    ASESOR: '🚗 Recepción y Órdenes',
    REFACCIONES: '📦 Refacciones',
    TECNICO: '🔧 Área Técnica'
};

export function navegarModulo(modulo, tabInicial = '') {
    state.moduloActivo = modulo;
    const tabs = TABS_POR_MODULO[modulo] || [];
    state.tab = tabInicial || tabs[0]?.id || '';
    actualizarHeaderYNav();
    renderVistaActual();
    window.scrollTo({ top: 0, behavior: 'instant' });
}

export function cambiarTab(tabId) {
    state.tab = tabId;
    actualizarHeaderYNav();
    renderVistaActual();
    window.scrollTo({ top: 0, behavior: 'instant' });
}

export function filtrarPorMarca(arr) {
    return state.marca === 'GLOBAL' ? arr : arr.filter(x => x.marca === state.marca);
}

function calcularBadges() {
    const hoy = hoyISO();
    const prox = proximoDiaLaboralISO();
    const baseCitas = filtrarPorMarca(state.citas);
    const abiertas = baseCitas.filter(c => ESTATUS_ABIERTOS_TALLER.includes(c.status));
    const sleeping = abiertas.filter(c => c.fecha && c.fecha < hoy).length;
    const nsAct = baseCitas.filter(c => c.status === 'No Show').length;
    const piezaL = baseCitas.filter(c => c.status === 'Pieza Llegó').length;
    const confirmPend = baseCitas.filter(c =>
        c.fecha === prox &&
        c.status === 'Agendada' &&
        c.confirmacionStatus !== 'Confirmada'
    ).length;
    const prepPend = baseCitas.filter(c => c.fecha === prox && c.status !== 'No Show' && c.status !== 'Cancelada' && (!c.refaccionesStatus || c.refaccionesStatus === 'Pendiente')).length;
    const presPend = filtrarPorMarca(state.presupuestos).filter(p => ['Solicitado', 'Cotizado'].includes(p.estatus)).length;
    const enBahia = baseCitas.filter(c => ['Recepcionado', 'En Trabajo', 'Detenido', 'Esperando Refacción', 'Esperando Autorización'].includes(c.status)).length;
    const termHoy = filtrarPorMarca(state.kpiTaller).filter(k => k.fecha === hoy).length;

    return {
        liderOrdenes: sleeping,
        citasConfirmar: confirmPend,
        rescate: nsAct + piezaL,
        asesorOrdenes: sleeping,
        refPrepick: prepPend,
        refPres: presPend,
        tecBahia: enBahia,
        tecHoy: termHoy
    };
}

function actualizarHeaderYNav() {
    document.getElementById('appTitle').textContent = TITULO_MODULO[state.moduloActivo] || 'DMS Postventa';
    document.getElementById('appUserSub').textContent = state.usuario || state.rol;

    // Marca switch
    const swWrap = document.getElementById('marcaSwitchWrap');
    swWrap.classList.toggle('oculto', state.marcaFija);
    document.querySelectorAll('#appMarcaSwitch button').forEach(btn => {
        const m = btn.dataset.marca;
        btn.className = '';
        if (m === state.marca) {
            btn.className = m === 'GAC' ? 'act-gac' : (m === 'GWM' ? 'act-gwm' : 'act-global');
        }
    });

    // Banner de retorno a Líder si está operando otro módulo
    const banner = document.getElementById('liderBackBanner');
    const operandoOtro = state.rol === 'LIDER' && state.moduloActivo !== 'LIDER';
    banner.classList.toggle('oculto', !operandoOtro);
    if (operandoOtro) {
        document.getElementById('liderBannerText').textContent = `Modo Líder → ${TITULO_MODULO[state.moduloActivo]}`;
    }

    // Bottom nav
    const badges = calcularBadges();
    const badgePorTab = (mod, tabId) => {
        if (mod === 'LIDER' && tabId === 'ordenes') return badges.liderOrdenes;
        if (mod === 'CITAS' && tabId === 'confirmar') return badges.citasConfirmar;
        if (mod === 'CITAS' && tabId === 'rescate') return badges.rescate;
        if (mod === 'ASESOR' && tabId === 'ordenes') return badges.asesorOrdenes;
        if (mod === 'REFACCIONES' && tabId === 'prepick') return badges.refPrepick;
        if (mod === 'REFACCIONES' && tabId === 'presupuestos') return badges.refPres;
        if (mod === 'TECNICO' && tabId === 'bahia') return badges.tecBahia;
        if (mod === 'TECNICO' && tabId === 'hoy') return badges.tecHoy;
        return 0;
    };

    const tabs = TABS_POR_MODULO[state.moduloActivo] || [];
    const nav = document.getElementById('bottomNav');
    nav.innerHTML = tabs.map(t => {
        const cnt = badgePorTab(state.moduloActivo, t.id);
        return `<button type="button" class="m-nav-btn ${state.tab === t.id ? 'activa' : ''}" data-nav-tab="${t.id}">
            <span class="ico">${t.ico}</span>
            <span>${t.lbl}</span>
            ${cnt > 0 ? `<span class="m-nav-badge">${cnt > 99 ? '99+' : cnt}</span>` : ''}
        </button>`;
    }).join('');
}

document.getElementById('bottomNav').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-nav-tab]');
    if (btn) cambiarTab(btn.dataset.navTab);
});

document.getElementById('appMarcaSwitch').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-marca]');
    if (!btn || state.marcaFija) return;
    state.marca = btn.dataset.marca;
    localStorage.setItem('dms_marca', state.marca);
    actualizarHeaderYNav();
    renderVistaActual();
});

document.getElementById('btnVolverLider').addEventListener('click', () => navegarModulo('LIDER', 'pulso'));

document.getElementById('btnPerfilMenu').addEventListener('click', () => {
    const modoTexto = isStandalone ? 'App instalada en celular' : 'Navegador móvil';
    abrirHoja({
        titulo: state.usuario || state.rol,
        subtitulo: `Perfil: ${state.rol} · ${modoTexto}`,
        bodyHTML: `
            <div class="m-stack">
                <div class="m-card" style="background:var(--bg);">
                    <div class="m-muted" style="margin-bottom:4px;">Estado de sincronización</div>
                    <strong>${state.online ? '🟢 Conectado en tiempo real' : '🟡 Trabajando con caché local (se sincronizará al volver señal)'}</strong>
                </div>
                ${!isStandalone ? `<button type="button" class="m-btn m-btn-ok m-btn-full" id="pfInstalar">📲 Ver cómo instalar ícono en mi celular</button>` : ''}
                ${state.rol === 'LIDER' ? `<button type="button" class="m-btn m-btn-soft m-btn-full" id="pfIrEquipo">👥 Editar Personal y Claves</button>` : ''}
                <button type="button" class="m-btn m-btn-err m-btn-full" id="pfSalir">🚪 Cerrar sesión / Cambiar clave</button>
            </div>`,
        onMount: (root) => {
            root.querySelector('#pfInstalar')?.addEventListener('click', () => {
                cerrarHoja();
                seleccionarGuiaOS(isIOS ? 'ios' : 'android');
                mostrarPantalla('screen-install');
            });
            root.querySelector('#pfIrEquipo')?.addEventListener('click', () => {
                cerrarHoja();
                navegarModulo('LIDER', 'equipo');
            });
            root.querySelector('#pfSalir')?.addEventListener('click', () => {
                cerrarHoja();
                cerrarSesion();
            });
        }
    });
});

function cerrarSesion() {
    unsubs.forEach(u => { try { u(); } catch {} });
    unsubs = [];
    clearInterval(timerLiveRelojes);
    localStorage.removeItem('dms_rol');
    localStorage.removeItem('dms_usuario');
    localStorage.removeItem('dms_marca');
    localStorage.removeItem('dms_marca_fija');
    localStorage.removeItem('dms_personal');
    localStorage.removeItem('dms_bahia');
    state.rol = '';
    state.moduloActivo = '';
    mostrarPantalla('screen-login');
    setTimeout(() => pinInput.focus(), 60);
}

// ================= RENDERIZACIÓN POR MÓDULO Y RELOJES EN VIVO =================
export function renderVistaActual() {
    const root = document.getElementById('appContent');
    if (!root || !state.moduloActivo) return;

    // No re-renderizar si el usuario está escribiendo dentro de un formulario activo en Agendar o Sin Cita
    const activeEl = document.activeElement;
    const escribiendoEnForm = activeEl && root.contains(activeEl) && ['INPUT', 'TEXTAREA', 'SELECT'].includes(activeEl.tagName);
    if (escribiendoEnForm && ((state.moduloActivo === 'CITAS' && state.tab === 'nueva') || (state.moduloActivo === 'ASESOR' && state.tab === 'sincita') || (state.moduloActivo === 'LIDER' && state.tab === 'equipo'))) {
        actualizarHeaderYNav();
        return;
    }

    const ctx = { state, navegarModulo, cambiarTab, filtrarPorMarca, rerender: () => { actualizarHeaderYNav(); renderVistaActual(); } };

    if (state.moduloActivo === 'LIDER') renderLiderView(root, ctx);
    else if (state.moduloActivo === 'CITAS') renderCitasView(root, ctx);
    else if (state.moduloActivo === 'ASESOR') renderAsesorView(root, ctx);
    else if (state.moduloActivo === 'REFACCIONES') renderRefaccionesView(root, ctx);
    else if (state.moduloActivo === 'TECNICO') renderTecnicoView(root, ctx);

    actualizarHeaderYNav();
    iniciarRelojesLive();
}

function iniciarRelojesLive() {
    clearInterval(timerLiveRelojes);
    const timers = document.querySelectorAll('[data-live-timer="1"]');
    if (!timers.length) return;
    const tick = () => {
        const ahora = Date.now();
        document.querySelectorAll('[data-live-timer="1"]').forEach(el => {
            const acc = Number(el.dataset.acc) || 0;
            const running = el.dataset.running === 'true';
            const start = Number(el.dataset.start) || 0;
            const extra = (running && start > 0) ? Math.max(0, Math.floor((ahora - start) / 1000)) : 0;
            const secs = acc + extra;
            const h = Math.floor(secs / 3600);
            const m = Math.floor((secs % 3600) / 60);
            const s = secs % 60;
            el.textContent = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
        });
    };
    tick();
    timerLiveRelojes = setInterval(tick, 1000);
}

// ================= SUSCRIPCIONES EN TIEMPO REAL =================
function conectarFirestoreEnVivo() {
    unsubs.forEach(u => { try { u(); } catch {} });
    unsubs = [];

    unsubs.push(suscribirConfigPersonal((cfg) => {
        state.personal = cfg;
        renderVistaActual();
    }));

    unsubs.push(onSnapshot(collection(db, 'citas'), (snap) => {
        state.citas = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        renderVistaActual();
    }, (err) => {
        console.error('Error citas:', err);
        mostrarToast('Usando datos en caché local', '');
    }));

    unsubs.push(onSnapshot(collection(db, 'kpi_taller'), (snap) => {
        state.kpiTaller = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        renderVistaActual();
    }, () => {}));

    unsubs.push(onSnapshot(collection(db, 'presupuestos'), (snap) => {
        state.presupuestos = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        renderVistaActual();
    }, () => {}));

    unsubs.push(onSnapshot(collection(db, 'ventas_perdidas'), (snap) => {
        state.ventasPerdidas = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        renderVistaActual();
    }, () => {}));
}

function arrancarAplicacion(ses) {
    state.rol = ses.rol;
    state.usuario = ses.usuario;
    state.marca = ses.marca || 'GLOBAL';
    state.marcaFija = Boolean(ses.marcaFija);
    state.esClavePersonal = Boolean(ses.esClavePersonal);
    state.bahia = ses.bahia || 'Bahía 1';
    state.soloMiasAsesor = false;
    state.soloMiasTecnico = false;

    if (!isStandalone) {
        document.getElementById('btnInstallTop')?.classList.remove('oculto');
    }

    mostrarPantalla('screen-app');
    conectarFirestoreEnVivo();
    navegarModulo(ses.rol);
}

// ================= INICIO =================
actualizarEstadoRed();
seleccionarGuiaOS(isIOS ? 'ios' : 'android');

const sesionPrevia = cargarSesionGuardada();
const guiaYaVista = localStorage.getItem('dms_install_seen') === '1';

if (sesionPrevia) {
    arrancarAplicacion(sesionPrevia);
} else if (!isStandalone && !guiaYaVista) {
    mostrarPantalla('screen-install');
} else {
    mostrarPantalla('screen-login');
}
