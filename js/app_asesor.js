// ==========================================
// SECCIÓN 1: IMPORTACIONES Y VARIABLES GLOBALES
// ==========================================
import { db, collection, getDocs, query, where, doc, updateDoc, getDoc, addDoc, deleteDoc } from './firebase-config.js';
import { generarPDFResultados } from './pdf_service.js';
import { catalogoServicios, obtenerPrecioServicio } from './data.js';

const dmsRol = localStorage.getItem('dms_rol');
if (dmsRol !== 'ASESOR') window.location.href = 'index.html';

const tbodyAsesor = document.getElementById('tbodyAsesor');
const tbodyPendientes = document.getElementById('tbodyPendientes');
let citasDelDia = [], citasPendientes = [], citaEnVentana = null, kpiMarcaActual = 'GLOBAL';

const inputFiltro = document.getElementById('filtroFechaAsesor');
const filtroFecha = flatpickr(inputFiltro, {
    locale: "es", defaultDate: "today",
    disable: [function (date) { return (date.getDay() === 0 || date.getDay() === 6); }],
    onChange: function (selectedDates, dateStr) { cargarTablaRecepcion(dateStr); }
});

const hoy = new Date();
const hoyStr = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-${String(hoy.getDate()).padStart(2, '0')}`;

const HTML_LOADER = `<div class="loader-container"><div class="loader"><div class="circle"></div><div class="circle"></div><div class="circle"></div><div class="circle"></div></div></div>`;

// --- MODO ADMINISTRADOR (Konami Code: 0520) ---
let secretBuffer = '';
let isAdminMode = false;
document.addEventListener('keydown', (e) => {
    secretBuffer += e.key;
    if (secretBuffer.length > 4) secretBuffer = secretBuffer.slice(-4);
    if (secretBuffer === '0520') {
        isAdminMode = !isAdminMode;
        Swal.fire({
            title: isAdminMode ? 'Modo Administrador Activado' : 'Modo Administrador Desactivado',
            text: isAdminMode ? 'Ahora puedes borrar registros.' : 'Volviendo a modo lectura.',
            icon: isAdminMode ? 'warning' : 'info',
            toast: true, position: 'top-end', showConfirmButton: false, timer: 3000
        });
        
        cargarTablaRecepcion();
        if(document.getElementById('tabPendientes').style.display === 'block') cargarUnidadesPendientes();
        secretBuffer = ''; 
    }
});

// ==========================================
// SECCIÓN 2: TABS, KPIS Y BUSCADOR GLOBAL
// ==========================================
document.querySelectorAll('.side-tab-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
        document.querySelectorAll('.side-tab-btn').forEach(b => b.classList.remove('active'));
        document.querySelectorAll('.tab-content').forEach(c => c.style.display = 'none');
        e.target.classList.add('active');
        const targetId = e.target.getAttribute('data-tab');
        document.getElementById(targetId).style.display = 'block';
        if (targetId === 'tabPendientes') cargarUnidadesPendientes();
    });
});

document.querySelectorAll('.btn-kpi-filtro').forEach(btn => {
    btn.addEventListener('click', (e) => {
        document.querySelectorAll('.btn-kpi-filtro').forEach(b => { b.style.background = 'transparent'; b.style.color = 'var(--text-muted)'; });
        e.target.style.background = '#0f172a'; e.target.style.color = 'white';
        kpiMarcaActual = e.target.getAttribute('data-marca');
        actualizarKPIs();
    });
});

function actualizarKPIs() {
    let filtradas = kpiMarcaActual === 'GLOBAL' ? citasDelDia : citasDelDia.filter(c => c.marca === kpiMarcaActual);
    
    document.getElementById('kpi-citas').innerText = filtradas.length;
    document.getElementById('kpi-ingresos').innerText = filtradas.filter(c => ['Recepcionado', 'En Trabajo', 'Detenido', 'Terminado'].includes(c.status)).length;
    document.getElementById('kpi-noshow').innerText = filtradas.filter(c => c.status === 'No Show').length;

    // Lógica para medir Adicionales
    let adicionales = filtradas.filter(c => c.isAdicional);
    let totalDinero = adicionales.reduce((sum, c) => sum + (Number(c.precioServicio) || 0), 0);
    
    const countEl = document.getElementById('uiCountAdicionales');
    const totalEl = document.getElementById('uiTotalAdicionales');
    if(countEl) countEl.innerText = adicionales.length + (adicionales.length === 1 ? ' Servicio' : ' Servicios');
    if(totalEl) totalEl.innerText = `$${totalDinero.toLocaleString('es-MX')} MXN`;
}

// Lógica de Búsqueda Global (Buscar y Regresar)
const btnBuscar = document.getElementById('btnBuscarGlobal');
const inpBuscar = document.getElementById('inpBusquedaGlobal');
let busquedaActiva = false;

if(btnBuscar) {
    btnBuscar.addEventListener('click', async () => {
        if (busquedaActiva) {
            inpBuscar.value = '';
            btnBuscar.innerText = 'Buscar';
            btnBuscar.style.background = '#f1f5f9';
            btnBuscar.style.color = '#0f172a';
            busquedaActiva = false;
            cargarTablaRecepcion(); 
            return;
        }

        const val = inpBuscar.value.toUpperCase().trim();
        if (!val) {
            cargarTablaRecepcion(); 
            return; 
        }
    
        // Solución al error de nulidad al buscar: Cambio de pestaña seguro
        document.getElementById('tabRecepcion').style.display = 'block';
        document.getElementById('tabPendientes').style.display = 'none';
        document.querySelectorAll('.side-tab-btn').forEach(b => b.classList.remove('active'));
        const tabActive = document.querySelector('.side-tab-btn[data-tab="tabRecepcion"]');
        if(tabActive) tabActive.classList.add('active');

        tbodyAsesor.innerHTML = `<tr><td colspan="8">${HTML_LOADER}</td></tr>`;
    
        try {
            let q;
            if (val.length > 9) q = query(collection(db, "citas"), where("vin", "==", val));
            else q = query(collection(db, "citas"), where("placas", "==", val));
    
            const snap = await getDocs(q);
            let resultados = [];
            snap.forEach(d => { let data = d.data(); data.id = d.id; resultados.push(data); });
    
            btnBuscar.innerText = 'Regresar';
            btnBuscar.style.background = '#0f172a';
            btnBuscar.style.color = 'white';
            busquedaActiva = true;

            if (resultados.length === 0) {
                tbodyAsesor.innerHTML = '<tr><td colspan="8" style="text-align: center; color:red; font-weight:bold;">No se encontró ningún vehículo con esa Placa/VIN.</td></tr>';
                return;
            }
    
            citasDelDia = resultados; 
            renderTableRows(resultados, tbodyAsesor, 'busqueda');

        } catch (e) {
            console.error("Error al procesar la búsqueda global:", e);
            tbodyAsesor.innerHTML = '<tr><td colspan="8" style="color:red; text-align:center;">Error en la búsqueda</td></tr>';
        }
    });
}

// ==========================================
// SECCIÓN 3: CONSULTAS A FIREBASE (Carga de Datos)
// ==========================================
async function cargarTablaRecepcion(fecha = inputFiltro.value) {
    if (!fecha) return;
    tbodyAsesor.innerHTML = `<tr><td colspan="8">${HTML_LOADER}</td></tr>`;
    try {
        const snapshot = await getDocs(query(collection(db, "citas"), where("fecha", "==", fecha)));
        citasDelDia = [];
        snapshot.forEach(d => { const data = d.data(); data.id = d.id; citasDelDia.push(data); });
        citasDelDia.sort((a, b) => (a.hora || '').localeCompare(b.hora || ''));
        actualizarKPIs();

        if (citasDelDia.length === 0) { 
            tbodyAsesor.innerHTML = '<tr><td colspan="8" style="text-align: center; color:gray;">Sin citas registradas hoy.</td></tr>'; 
            return; 
        }
        renderTableRows(citasDelDia, tbodyAsesor, 'hoy');
    } catch (error) { 
        console.error("Fallo al descargar citas:", error);
        tbodyAsesor.innerHTML = '<tr><td colspan="8" style="color:red; text-align:center;">Error BD</td></tr>'; 
    }
}

async function cargarUnidadesPendientes() {
    tbodyPendientes.innerHTML = `<tr><td colspan="8">${HTML_LOADER}</td></tr>`;
    try {
        const snapshot = await getDocs(query(collection(db, "citas"), where("status", "in", ['Recepcionado', 'En Trabajo', 'Detenido', 'Terminado'])));
        citasPendientes = [];
        snapshot.forEach(d => {
            const data = d.data();
            if (data.fecha < hoyStr) { data.id = d.id; citasPendientes.push(data); }
        });
        citasPendientes.sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''));
        
        if (citasPendientes.length === 0) { 
            tbodyPendientes.innerHTML = '<tr><td colspan="8" style="text-align: center; color:gray;">No hay vehículos rezagados.</td></tr>'; 
            return; 
        }
        renderTableRows(citasPendientes, tbodyPendientes, 'pendientes');
    } catch (e) { 
        console.error("Fallo al descargar pendientes:", e);
        tbodyPendientes.innerHTML = '<tr><td colspan="8" style="color:red; text-align:center;">Error BD</td></tr>'; 
    }
}

// ==========================================
// SECCIÓN 4: RENDERIZADO DE INTERFAZ (UI Tabla 8 Columnas)
// ==========================================
function renderTableRows(arrayCitas, tbodyDOM, origen) {
    tbodyDOM.innerHTML = '';
    arrayCitas.forEach((c, index) => {
        const tagMarca = c.marca === 'GWM' ? '<span style="color:#0066CC; font-weight:900;">GWM</span>' : '<span style="color:#dc2626; font-weight:900;">GAC</span>';
        const statusReal = c.status || 'Agendada'; 

        let badgeBg = 'transparent', badgeCol = '#64748b', badgeBorder = '#cbd5e1';
        if (statusReal === 'Recepcionado') { badgeBg = '#eff6ff'; badgeCol = '#1e40af'; badgeBorder = '#bfdbfe'; }
        if (statusReal === 'En Trabajo') { badgeBg = '#fefce8'; badgeCol = '#854d0e'; badgeBorder = '#fef08a'; }
        if (statusReal === 'Detenido') { badgeBg = '#fff7ed'; badgeCol = '#c2410c'; badgeBorder = '#fed7aa'; }
        if (statusReal === 'Terminado') { badgeBg = '#f0fdf4'; badgeCol = '#16a34a'; badgeBorder = '#bbf7d0'; }
        if (statusReal === 'Entregado') { badgeBg = '#10b981'; badgeCol = 'white'; badgeBorder = '#10b981'; }
        if (statusReal === 'No Show') { badgeBg = '#fef2f2'; badgeCol = '#dc2626'; badgeBorder = '#fecaca'; }

        let htmlEstatus = '';
        if (statusReal === 'No Show') {
            htmlEstatus = `<span class="badge-revert-noshow" data-id="${c.id}" style="border:1px solid ${badgeBorder}; padding:4px 10px; border-radius:6px; font-size:11px; font-weight:bold; background:${badgeBg}; color:${badgeCol}; cursor:pointer;" title="Clic para regresar a Agendada">NO SHOW</span>`;
        } else if (statusReal === 'Agendada') {
            htmlEstatus = `<span class="badge-quick-recepcion" data-index="${index}" data-origen="${origen}" style="border:1px dashed #94a3b8; padding:4px 10px; border-radius:6px; font-size:11px; font-weight:bold; background:white; color:#475569; cursor:pointer;" title="Opciones Rápidas">AGENDADA</span>`;
        } else {
            htmlEstatus = `<span style="border:1px solid ${badgeBorder}; padding:4px 10px; border-radius:6px; font-size:11px; font-weight:bold; background:${badgeBg}; color:${badgeCol};">${statusReal.toUpperCase()}</span>`;
        }

        const strServicio = `<span style="font-size:16px; letter-spacing:4px;">${c.etiquetas ? c.etiquetas.join('') : ''}</span>`;
        const adminBtn = isAdminMode ? `<button class="btn-admin-del" data-index="${index}" data-origen="${origen}" style="color:#ef4444; background:none; border:none; cursor:pointer; margin-right:8px; font-size:14px;" title="Borrar Definitivamente">🗑️</button>` : '';
        const strHoraFecha = origen === 'hoy' ? `<strong>${adminBtn}${c.hora || 'S/H'}</strong>` : `<strong>${adminBtn}${c.fecha}</strong><br><span style="font-size:10px;">${c.hora || 'S/H'}</span>`;
        
        const tr = document.createElement('tr');
        if (statusReal === 'No Show') tr.style.opacity = '0.6';
        if (statusReal === 'Entregado') tr.style.background = 'rgba(220, 252, 231, 0.4)';

        tr.innerHTML = `
            <td>${strHoraFecha}</td>
            <td>${tagMarca}<br>${c.modelo}</td>
            <td class="col-cliente"><strong>${c.nombreCliente}</strong></td>
            <td style="font-size:11px; text-transform:uppercase;">
                <span class="btn-info-cliente" data-index="${index}" data-origen="${origen}" style="cursor:pointer; color:#0f172a; font-weight:800;" title="Ver Datos de Cliente">${c.vin}</span>
            </td>
            <td><div style="font-weight:bold; font-size:12px; color:#0f172a;">${c.placas || 'S/P'}</div></td>
            <td class="col-servicio" style="text-align:center;">${strServicio}</td>
            <td>${htmlEstatus}</td>
            <td style="text-align:center;">
                <button class="btn-abrir-ventana" data-origen="${origen}" data-index="${index}" style="background:#0f172a; color:white; border:none; padding:8px 12px; border-radius:6px; cursor:pointer; font-size:11px; font-weight:bold;">Ventana</button>
            </td>
        `;
        tbodyDOM.appendChild(tr);
    });
}

// ==========================================
// SECCIÓN 5: LÓGICA DE VENTANA MAESTRA Y FLUJO DE TRABAJO
// ==========================================
const btnToggle = document.getElementById('btnToggleMenu');
if(btnToggle) {
    btnToggle.addEventListener('click', () => {
        document.getElementById('sidebarMenu').classList.toggle('collapsed');
    });
}

function abrirVentanaMaster(cita, modo = 'completo') {
    citaEnVentana = cita;
    document.getElementById('vmAutoCliente').innerText = `${cita.marca} ${cita.modelo} | ${cita.nombreCliente}`;
    const cajaBotones = document.getElementById('vmBotonesDinamicos');
    cajaBotones.innerHTML = '';

    const iconCar = `<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4"></path></svg>`;
    const iconX = `<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"></path></svg>`;
    const iconChecklist = `<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"></path></svg>`;
    const iconDiag = `<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4"></path></svg>`;
    const iconMoney = `<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>`;
    const iconPlus = `<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4"></path></svg>`;
    const iconCheck = `<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7"></path></svg>`;
    const iconWP = `<svg fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"></path></svg>`;

    if (modo === 'info') {
        document.getElementById('vmAutoCliente').innerText = `Detalle de Servicio y Comercial`;
        cajaBotones.innerHTML += `
            <div style="font-size:13px; color:#334155; margin-bottom:15px; line-height:1.6; background:#f1f5f9; padding:15px; border-radius:8px;">
                <strong>👤 Cliente:</strong> ${cita.nombreCliente}<br>
                <strong>📞 Teléfono:</strong> ${cita.telefono}<br>
                <strong>🚗 VIN:</strong> <span style="font-family:monospace; font-weight:bold;">${cita.vin}</span><br>
                <div style="border-top:1px solid #cbd5e1; margin:10px 0;"></div>
                <strong>🛠️ Detalle de Cita:</strong> ${cita.detalle || 'Sin descripción'}<br>
                <strong>💳 Pago:</strong> ${cita.metodoPago || 'N/A'} | <strong>🧾 Factura:</strong> ${cita.requiereFactura || 'No'}<br>
                ${cita.requiereFactura === 'Sí' ? `<strong>📝 Datos Fac:</strong> ${cita.datosFacturacion}<br>` : ''}
            </div>
            <button class="btn-pro-action" style="background:#25D366; color:white; border:none;" onclick="window.open('https://wa.me/52${cita.telefono}', '_blank')">${iconWP} Contactar por WhatsApp</button>
        `;
    } 
    else if (modo === 'rapido') {
        cajaBotones.innerHTML += `<button class="btn-pro-action primary" data-action="recepcionar">${iconCar} Recibir Unidad (Inventario)</button>`;
        cajaBotones.innerHTML += `<button class="btn-pro-action danger" data-action="noshow">${iconX} Marcar No Show</button>`;
    } 
    else {
        const isMant = (cita.etiquetas || []).includes('🟢');
        const isRepDiag = (cita.etiquetas || []).includes('🟡') || (cita.etiquetas || []).includes('🔴');

        if (cita.status === 'Agendada') {
            cajaBotones.innerHTML += `<button class="btn-pro-action primary" data-action="recepcionar">${iconCar} Recibir Unidad (Inventario)</button>`;
            cajaBotones.innerHTML += `<button class="btn-pro-action danger" data-action="noshow">${iconX} Marcar No Show</button>`;
        }
        if (['Recepcionado', 'En Trabajo', 'Detenido', 'Terminado'].includes(cita.status)) {
            if (isMant) cajaBotones.innerHTML += `<button class="btn-pro-action" data-action="checklist">${iconChecklist} Ver Check List (PDF)</button>`;
            if (isRepDiag) cajaBotones.innerHTML += `<button class="btn-pro-action" data-action="diagnostico">${iconDiag} Resultado de Diagnóstico</button>`;
            cajaBotones.innerHTML += `<button class="btn-pro-action" data-action="presupuesto" style="color:#047857; border-color:#a7f3d0;">${iconMoney} Módulo de Presupuesto</button>`;
            cajaBotones.innerHTML += `<button class="btn-pro-action" data-action="adicional">${iconPlus} Vender Trabajo Adicional</button>`;
            
            if (cita.status === 'Terminado') {
                cajaBotones.innerHTML += `<button class="btn-pro-action primary" data-action="entregar" style="background:#16a34a;">${iconCheck} Entregar Unidad al Cliente</button>`;
            } else {
                cajaBotones.innerHTML += `<p style="font-size:11px; color:gray; text-align:center; margin-top:10px;">La unidad aún está en Taller.</p>`;
            }
        }
        if (cita.status === 'Entregado') {
            cajaBotones.innerHTML += `<div style="text-align:center; padding:15px; color:#10b981; font-weight:bold; border:1px solid #e2e8f0; border-radius:8px;">Unidad Entregada Exitosamente</div>`;
            cajaBotones.innerHTML += `<button class="btn-pro-action" data-action="checklist">${iconChecklist} Reimprimir PDF de Servicio</button>`;
        }

        if (isAdminMode) {
            cajaBotones.innerHTML += `<div style="border-top:1px dashed #cbd5e1; margin-top:15px; padding-top:10px;"></div>`;
            cajaBotones.innerHTML += `<button class="btn-pro-action danger" data-action="admin-delete" style="background:#fef2f2;">🗑️ (ADMIN) Borrar Registro BD</button>`;
        }
    }
    document.getElementById('modalVentanaMaster').style.display = 'flex';
}

// Delegación de Eventos General
document.addEventListener('click', (e) => {
    const btnInfo = e.target.closest('.btn-info-cliente');
    if (btnInfo) {
        const cita = btnInfo.getAttribute('data-origen') === 'pendientes' ? citasPendientes[btnInfo.getAttribute('data-index')] : citasDelDia[btnInfo.getAttribute('data-index')];
        abrirVentanaMaster(cita, 'info');
    }
    
    const badgeQuick = e.target.closest('.badge-quick-recepcion');
    if (badgeQuick) {
        const cita = badgeQuick.getAttribute('data-origen') === 'pendientes' ? citasPendientes[badgeQuick.getAttribute('data-index')] : citasDelDia[badgeQuick.getAttribute('data-index')];
        abrirVentanaMaster(cita, 'rapido');
    }

    const btnVentana = e.target.closest('.btn-abrir-ventana');
    if (btnVentana) {
        const cita = btnVentana.getAttribute('data-origen') === 'pendientes' ? citasPendientes[btnVentana.getAttribute('data-index')] : citasDelDia[btnVentana.getAttribute('data-index')];
        abrirVentanaMaster(cita, 'completo');
    }

    const btnAdminDel = e.target.closest('.btn-admin-del');
    if (btnAdminDel) {
        citaEnVentana = btnAdminDel.getAttribute('data-origen') === 'pendientes' ? citasPendientes[btnAdminDel.getAttribute('data-index')] : citasDelDia[btnAdminDel.getAttribute('data-index')];
        flujoAdminBorrar();
    }

    const badgeNoShow = e.target.closest('.badge-revert-noshow');
    if (badgeNoShow) revertirNoShow(badgeNoShow.getAttribute('data-id'));
    
    const btnPro = e.target.closest('.btn-pro-action');
    if (btnPro) {
        e.preventDefault();
        const action = btnPro.getAttribute('data-action');
        document.getElementById('modalVentanaMaster').style.display = 'none'; 
        
        if (action === 'recepcionar') flujoRecepcion();
        if (action === 'noshow') marcarNoShow();
        if (action === 'checklist') flujoChecklistPDF();
        if (action === 'diagnostico') flujoDiagnostico();
        if (action === 'presupuesto') flujoPresupuesto();
        if (action === 'adicional') flujoAdicional();
        if (action === 'entregar') flujoEntrega();
        if (action === 'admin-delete') flujoAdminBorrar();
    }
});

function mostrarAnimacionRecepcion() {
    Swal.fire({
        html: `
        <div class="success-card-container">
            <div class="success-card">
                <div class="peer" onclick="Swal.close()"></div>
                <div class="shape1"></div>
                <div class="shape2">¡Listo!<br/><span style="font-size:12px; font-weight:normal;">Clic para cerrar</span></div>
                <div class="text-content">RECEPCIÓN<br/>COMPLETA</div>
            </div>
        </div>`,
        showConfirmButton: false,
        background: 'transparent',
        backdrop: 'rgba(15, 23, 42, 0.8)'
    });
}

async function flujoRecepcion() {
    if(citaEnVentana.isAdicional) {
        try {
            await updateDoc(doc(db, "citas", citaEnVentana.id), { status: 'Recepcionado' });
            mostrarAnimacionRecepcion();
            cargarTablaRecepcion();
        } catch(e) { Swal.fire('Error', 'Fallo al recepcionar adicional.', 'error'); }
        return;
    }

    const { value: formValues } = await Swal.fire({
        title: 'Recepción de Unidad',
        html: `<div style="text-align:left; font-size:13px;"><label>Placas del Vehículo:</label><input id="swal-placas" class="swal2-input" value="${citaEnVentana.placas !== 'S/P' ? citaEnVentana.placas : ''}" placeholder="Ej. YXX-123A" style="text-transform:uppercase; max-width:100%; margin-bottom:15px;"><label>Kilometraje de Ingreso:</label><input id="swal-km" type="number" class="swal2-input" placeholder="Ej. 10500" style="max-width:100%;"></div>`,
        focusConfirm: false, showCancelButton: true, confirmButtonText: 'Confirmar Ingreso', cancelButtonText: 'Cancelar',
        preConfirm: () => {
            const placas = document.getElementById('swal-placas').value.toUpperCase();
            const km = document.getElementById('swal-km').value;
            if (!placas || !km) Swal.showValidationMessage('Placas y Kilometraje son obligatorios');
            return { placas, km };
        }
    });

    if (formValues) {
        try {
            await updateDoc(doc(db, "citas", citaEnVentana.id), { status: 'Recepcionado', placas: formValues.placas, kmIngreso: formValues.km });
            mostrarAnimacionRecepcion();
            cargarTablaRecepcion();
        } catch (e) { Swal.fire('Error', 'No se pudo guardar la recepción.', 'error'); }
    }
}

async function revertirNoShow(idDoc) {
    if (await Swal.fire({ title: '¿El cliente llegó tarde?', text: 'Se revertirá a "Agendada".', icon: 'question', showCancelButton: true, confirmButtonText: 'Sí, Revertir', cancelButtonText: 'Cancelar' }).then(r => r.isConfirmed)) {
        try { await updateDoc(doc(db, "citas", idDoc), { status: 'Agendada' }); Swal.fire({ title: 'Restaurado', icon: 'success', timer: 1500, showConfirmButton: false }); cargarTablaRecepcion(); } catch (err) { Swal.fire('Error', 'No se pudo restaurar.', 'error'); }
    }
}
async function marcarNoShow() {
    if (await Swal.fire({ title: '¿Confirmar NO SHOW?', text: 'Pasará a rescate.', icon: 'warning', showCancelButton: true, confirmButtonText: 'Sí, confirmar', cancelButtonText: 'Cancelar' }).then(r => r.isConfirmed)) {
        try { await updateDoc(doc(db, "citas", citaEnVentana.id), { status: 'No Show', timestampNoShow: new Date().toISOString() }); cargarTablaRecepcion(); } catch (error) { Swal.fire("Error", "Fallo al actualizar.", "error"); }
    }
}
async function flujoChecklistPDF() {
    try {
        Swal.fire({ title: 'Generando Reporte...', html: `<div style="margin-top:20px;">${HTML_LOADER}</div>`, showConfirmButton: false, allowOutsideClick: false });
        const docSnap = await getDoc(doc(db, "inspecciones_tecnicas", citaEnVentana.id));
        let tecnicoData = docSnap.exists() ? docSnap.data() : null;
        if (!tecnicoData) { Swal.fire('Aviso', 'El técnico aún no ha llenado el Checklist.', 'info'); return; }
        await generarPDFResultados(citaEnVentana, tecnicoData);
        Swal.close();
    } catch (e) { Swal.fire('Error', 'No se pudo generar el reporte.', 'error'); }
}
async function flujoDiagnostico() {
    try {
        const docSnap = await getDoc(doc(db, "inspecciones_tecnicas", citaEnVentana.id));
        const data = docSnap.exists() ? docSnap.data() : null;
        if (!data || !data.causaFallo) { Swal.fire('En Revisión', 'El técnico aún no emite el dictamen.', 'info'); return; }
        Swal.fire({ title: 'Dictamen Técnico', html: `<div style="text-align:left; background:#f8fafc; padding:15px; border-radius:8px; border:1px solid #e2e8f0; font-size:14px;"><p style="color:#b91c1c; font-weight:bold; margin-bottom:5px;">🔴 Causa:</p><p style="margin-bottom:15px; color:#334155;">${data.causaFallo}</p><p style="color:#15803d; font-weight:bold; margin-bottom:5px;">🟢 Remedio:</p><p style="color:#334155;">${data.remedioFallo}</p></div>`, icon: 'info', confirmButtonText: 'Entendido' });
    } catch (e) { console.error("Error leyendo diagnóstico:", e); }
}
async function flujoPresupuesto() {
    try {
        const docSnap = await getDoc(doc(db, "inspecciones_tecnicas", citaEnVentana.id));
        const data = docSnap.exists() ? docSnap.data() : null;
        let pedidoRefacciones = (data && data.notasPresupuesto) ? data.notasPresupuesto : 'El técnico no ha solicitado piezas.';
        const { value: moValue } = await Swal.fire({ title: 'Cotización / Presupuesto', html: `<div style="text-align:left; font-size:13px;"><label style="font-weight:bold; color:#0f172a;">Refacciones (Taller):</label><textarea class="swal2-textarea" readonly style="margin-top:5px; height:80px; background:#f1f5f9; color:#475569; font-size:12px;">${pedidoRefacciones}</textarea><label style="font-weight:bold; color:#0f172a; margin-top:15px; display:block;">Mano de Obra ($):</label><input id="swal-mo" type="number" class="swal2-input" placeholder="Ej. 1500" style="max-width:100%;"></div>`, showCancelButton: true, confirmButtonText: 'Guardar Presupuesto', cancelButtonText: 'Cerrar' });
        if (moValue !== undefined) Swal.fire('Guardado', `La Mano de Obra se adjuntó.`, 'success');
    } catch (e) { console.error("Error en presupuesto:", e); }
}
async function flujoEntrega() {
    const { value: formEntrega } = await Swal.fire({ title: 'Entregar Unidad', html: `<div style="text-align:left; font-size:13px;"><label style="font-weight:bold;">Nivel de Satisfacción:</label><select id="swal-sat" class="swal2-input" style="max-width:100%; margin-bottom:15px;"><option value="Satisfecho">😊 Satisfecho (Promotor)</option><option value="Neutral">😐 Neutral</option><option value="Insatisfecho">😠 Insatisfecho (Detractor)</option></select><label style="font-weight:bold;">Comentarios (Asesor):</label><textarea id="swal-comentarios" class="swal2-textarea" placeholder="Ej. Cliente se retira conforme..."></textarea></div>`, showCancelButton: true, confirmButtonText: 'Finalizar Entrega', cancelButtonText: 'Cancelar', preConfirm: () => { return { satisfaccion: document.getElementById('swal-sat').value, comentarios: document.getElementById('swal-comentarios').value } } });
    if (formEntrega) {
        try { await updateDoc(doc(db, "citas", citaEnVentana.id), { status: 'Entregado', calificacionCliente: formEntrega.satisfaccion, comentariosEntrega: formEntrega.comentarios }); Swal.fire('Unidad Entregada', 'El ciclo ha concluido.', 'success'); cargarTablaRecepcion(); } catch (e) { Swal.fire('Error', 'No se pudo registrar la entrega.', 'error'); }
    }
}
async function flujoAdminBorrar() {
    const confirm = await Swal.fire({ title: '¿ELIMINAR DEFINITIVAMENTE?', text: 'Se borrará la cita y el reporte. Afectará los KPI.', icon: 'error', showCancelButton: true, confirmButtonText: 'Sí, Borrar', cancelButtonText: 'Cancelar' });
    if(confirm.isConfirmed) {
        try { await deleteDoc(doc(db, "citas", citaEnVentana.id)); await deleteDoc(doc(db, "inspecciones_tecnicas", citaEnVentana.id)); Swal.fire({ title: 'Borrado', icon: 'success', timer: 1500, showConfirmButton: false }); cargarTablaRecepcion(); } catch(e) { Swal.fire('Error', 'No se pudo eliminar.', 'error'); }
    }
}

// ----------------------------------------------------
// FLUJO: VENDER TRABAJO ADICIONAL (Nueva Tarjeta Lógica de Sin Cita)
// ----------------------------------------------------
async function flujoAdicional() {
    const htmlForm = `
        <div style="text-align:left; font-size:13px; display:flex; flex-direction:column; gap:10px;">
            <div style="margin-bottom:10px; padding:15px; background:#f1f5f9; border-radius:8px; border:1px solid #cbd5e1;">
                <label style="font-weight:bold; color:#0f172a; display:block; margin-bottom:10px; font-size:14px;">Tipo de Trabajo Adicional:</label>
                <label style="display:flex; align-items:center; gap:8px; margin-bottom:10px; cursor:pointer;"><input type="radio" name="tipoAdicional" id="ad-chk-mant" value="Mantenimiento" style="width:16px; height:16px;"> 🟢 Mantenimiento</label>
                <label style="display:flex; align-items:center; gap:8px; cursor:pointer;"><input type="radio" name="tipoAdicional" id="ad-chk-rep" value="Reparacion" style="width:16px; height:16px;" checked> 🟡/🔴 Reparación / Diagnóstico</label>
            </div>
            
            <div id="ad-box-mant" style="display:none; padding:15px; border:1px solid #10b981; border-radius:8px; background:#f0fdf4;">
                <label style="font-weight:bold; color:#0f172a;">Kilometraje a cotizar para el ${citaEnVentana.modelo}:</label>
                <select id="ad-km" class="swal2-select" style="margin:0; width:100%; display:block; padding:8px;"><option value="">Seleccione KM...</option></select>
            </div>

            <div id="ad-box-rep" style="display:block; padding:10px 0;">
                <label style="font-weight:bold; color:#0f172a;">Detalle del Trabajo Extra:</label>
                <textarea id="ad-detalle" class="swal2-textarea" placeholder="Describa el adicional vendido..." style="margin:0; width:100%; height:80px;"></textarea>
            </div>
        </div>
    `;

    const { value: formValues } = await Swal.fire({
        title: 'Trabajo Adicional',
        html: htmlForm,
        focusConfirm: false, showCancelButton: true, confirmButtonText: 'Crear Fila de Trabajo', cancelButtonText: 'Cancelar',
        didOpen: () => {
            const chkMant = document.getElementById('ad-chk-mant');
            const chkRep = document.getElementById('ad-chk-rep');
            const boxMant = document.getElementById('ad-box-mant');
            const boxRep = document.getElementById('ad-box-rep');
            const selKm = document.getElementById('ad-km');

            if(catalogoServicios[citaEnVentana.marca]) {
                catalogoServicios[citaEnVentana.marca].kms.forEach(k => selKm.appendChild(new Option(k + ' KM', k)));
            }

            const toggleBoxes = () => {
                if(chkMant.checked) { boxMant.style.display = 'block'; boxRep.style.display = 'none'; } 
                else { boxMant.style.display = 'none'; boxRep.style.display = 'block'; }
            };
            chkMant.addEventListener('change', toggleBoxes);
            chkRep.addEventListener('change', toggleBoxes);
        },
        preConfirm: () => {
            const isMant = document.getElementById('ad-chk-mant').checked;
            const det = document.getElementById('ad-detalle').value.trim();
            const kmAdicional = parseInt(document.getElementById('ad-km').value) || 0;

            if(isMant && !kmAdicional) { Swal.showValidationMessage('Seleccione el kilometraje.'); return false; }
            if(!isMant && !det) { Swal.showValidationMessage('Describa el trabajo a realizar.'); return false; }

            let etiquetas = isMant ? ['🟢'] : ['🟡', '🔴'];
            let detalleTexto = isMant ? `Mant ${kmAdicional.toLocaleString()}K` : det;
            let precioBase = isMant ? obtenerPrecioServicio(citaEnVentana.marca, citaEnVentana.modelo, kmAdicional) : 0;
            return { isMant, etiquetas, detalleTexto, precioBase };
        }
    });

    if (formValues) {
        try {
            const nuevaTarjetaAdicional = {
                ...citaEnVentana, 
                etiquetas: formValues.etiquetas,
                detalle: `[ADICIONAL] ${formValues.detalleTexto}`,
                precioServicio: formValues.precioBase,
                status: 'Agendada', 
                isAdicional: true,
                timestamp: new Date().toISOString()
            };
            delete nuevaTarjetaAdicional.id; 
            await addDoc(collection(db, "citas"), nuevaTarjetaAdicional);
            Swal.fire('Agregado', 'La nueva tarjeta [ADICIONAL] está lista para recepcionarse.', 'success');
            cargarTablaRecepcion();
        } catch (e) { Swal.fire('Error', 'Fallo al enviar a taller.', 'error'); }
    }
}

// ==========================================
// SECCIÓN 6: LÓGICA DE AGREGAR SIN CITA (WALK-IN)
// ==========================================
const btnSinCita = document.getElementById('btnAbrirSinCita');
if(btnSinCita) {
    btnSinCita.addEventListener('click', async () => {
        const htmlForm = `
            <div style="text-align:left; font-size:13px; display:flex; flex-direction:column; gap:10px; max-height:65vh; overflow-y:auto; padding-right:5px;">
                <div><label style="font-weight:bold; color:#0f172a;">Nombre Cliente *</label><input id="sc-nombre" class="swal2-input" placeholder="Nombre completo" style="margin:0; width:100%;"></div>
                <div><label style="font-weight:bold; color:#0f172a;">WhatsApp (10 Dígitos) *</label><input id="sc-tel" type="tel" maxlength="10" placeholder="Ej. 9211234567" class="swal2-input" style="margin:0; width:100%;"></div>
                <div><label style="font-weight:bold; color:#0f172a;">VIN (17 Caracteres) *</label><input id="sc-vin" maxlength="17" class="swal2-input" style="margin:0; width:100%; text-transform:uppercase;"></div>
                <div><label style="font-weight:bold; color:#0f172a;">Placas *</label><input id="sc-placas" class="swal2-input" placeholder="Ej. YX123" style="margin:0; width:100%; text-transform:uppercase;"></div>

                <div style="margin-top:10px; padding:15px; background:#f1f5f9; border-radius:8px; border:1px solid #cbd5e1;">
                    <label style="font-weight:bold; color:#0f172a; display:block; margin-bottom:10px; font-size:14px;">Motivo de Ingreso (Puede marcar varios):</label>
                    <label style="display:flex; align-items:center; gap:8px; margin-bottom:10px; cursor:pointer;"><input type="checkbox" id="sc-chk-mant" style="width:16px; height:16px;"> 🟢 Mantenimiento Preventivo</label>
                    <label style="display:flex; align-items:center; gap:8px; margin-bottom:10px; cursor:pointer;"><input type="checkbox" id="sc-chk-rep" style="width:16px; height:16px;"> 🟡 Reparación</label>
                    <label style="display:flex; align-items:center; gap:8px; cursor:pointer;"><input type="checkbox" id="sc-chk-diag" style="width:16px; height:16px;"> 🔴 Diagnóstico</label>
                </div>

                <div style="padding:10px 0;">
                    <label style="font-weight:bold; color:#0f172a;">Agencia *</label>
                    <select id="sc-marca" class="swal2-select" style="margin:0 0 10px 0; width:100%; display:block; padding:8px;"><option value="">Seleccione...</option><option value="GWM">GWM</option><option value="GAC">GAC</option></select>
                    <label style="font-weight:bold; color:#0f172a;">Modelo del Vehículo *</label>
                    <select id="sc-modelo" class="swal2-select" style="margin:0 0 10px 0; width:100%; display:block; padding:8px;"><option value="">Seleccione agencia primero</option></select>
                </div>

                <!-- Caja Dinámica: Solo si es Mantenimiento -->
                <div id="sc-box-mant" style="display:none; padding:15px; border:1px solid #10b981; border-radius:8px; background:#f0fdf4;">
                    <label style="font-weight:bold; color:#0f172a;">Kilometraje de Servicio *</label>
                    <select id="sc-km" class="swal2-select" style="margin:0; width:100%; display:block; padding:8px;"><option value="">Seleccione modelo primero</option></select>
                </div>

                <!-- Caja Dinámica: Solo si es Reparación/Diagnóstico -->
                <div id="sc-box-rep" style="display:none; padding:10px 0;">
                    <label style="font-weight:bold; color:#0f172a;">Motivo del Ingreso / Detalle *</label>
                    <textarea id="sc-detalle" class="swal2-textarea" placeholder="Describa la falla o solicitud..." style="margin:0; width:100%; height:80px;"></textarea>
                </div>
            </div>
        `;

        const { value: formValues } = await Swal.fire({
            title: 'Ingreso Sin Cita',
            html: htmlForm,
            focusConfirm: false, showCancelButton: true, confirmButtonText: 'Registrar', cancelButtonText: 'Cancelar',
            didOpen: () => {
                const chkMant = document.getElementById('sc-chk-mant');
                const chkRep = document.getElementById('sc-chk-rep');
                const chkDiag = document.getElementById('sc-chk-diag');
                
                const boxMant = document.getElementById('sc-box-mant');
                const boxRep = document.getElementById('sc-box-rep');
                
                const selMarca = document.getElementById('sc-marca');
                const selModelo = document.getElementById('sc-modelo');
                const selKm = document.getElementById('sc-km');

                const toggleBoxes = () => {
                    boxMant.style.display = chkMant.checked ? 'block' : 'none';
                    boxRep.style.display = (chkRep.checked || chkDiag.checked) ? 'block' : 'none';
                };
                chkMant.addEventListener('change', toggleBoxes);
                chkRep.addEventListener('change', toggleBoxes);
                chkDiag.addEventListener('change', toggleBoxes);

                selMarca.addEventListener('change', () => {
                    const marca = selMarca.value;
                    selModelo.innerHTML = '<option value="">Seleccione Modelo...</option>';
                    selKm.innerHTML = '<option value="">Seleccione KM...</option>';
                    if(marca && catalogoServicios[marca]) {
                        catalogoServicios[marca].modelos.forEach(m => selModelo.appendChild(new Option(m, m)));
                        catalogoServicios[marca].kms.forEach(k => selKm.appendChild(new Option(k + ' KM', k)));
                    }
                });
            },
            preConfirm: () => {
                const nombre = document.getElementById('sc-nombre').value.trim();
                const tel = document.getElementById('sc-tel').value.trim();
                const vin = document.getElementById('sc-vin').value.trim().toUpperCase();
                const placas = document.getElementById('sc-placas').value.trim().toUpperCase();
                
                const isMant = document.getElementById('sc-chk-mant').checked;
                const isRep = document.getElementById('sc-chk-rep').checked;
                const isDiag = document.getElementById('sc-chk-diag').checked;

                const marca = document.getElementById('sc-marca').value;
                const mod = document.getElementById('sc-modelo').value;
                const km = parseInt(document.getElementById('sc-km').value) || 0;
                const det = document.getElementById('sc-detalle').value.trim();

                if(!nombre || !tel || !vin || !placas) { Swal.showValidationMessage('Nombre, Teléfono, VIN y Placas son obligatorios'); return false; }
                if(vin.length !== 17) { Swal.showValidationMessage('El VIN debe tener exactamente 17 caracteres'); return false; }
                if(!isMant && !isRep && !isDiag) { Swal.showValidationMessage('Debe seleccionar al menos un Motivo de Ingreso'); return false; }
                if(!marca || !mod) { Swal.showValidationMessage('Seleccione Agencia y Modelo del vehículo'); return false; }

                let etiquetas = [];
                let detallesArray = [];
                let precioBase = 0;

                if (isMant) {
                    if(!km) { Swal.showValidationMessage('Seleccione el Kilometraje.'); return false; }
                    precioBase = obtenerPrecioServicio(marca, mod, km);
                    etiquetas.push('🟢');
                    detallesArray.push(`Mant ${km.toLocaleString()}K`);
                }
                
                if (isRep || isDiag) {
                    if(!det) { Swal.showValidationMessage('Describa el detalle de la falla solicitada'); return false; }
                    if(isRep) etiquetas.push('🟡');
                    if(isDiag) etiquetas.push('🔴');
                    detallesArray.push(det);
                }

                return { 
                    nombreCliente: nombre, telefono: tel, vin: vin, placas: placas, 
                    marca: marca, modelo: mod, kilometraje: km, 
                    etiquetas: etiquetas, detalle: detallesArray.join(' | '),
                    precioServicio: precioBase, costoExtra: (isRep || isDiag)
                };
            }
        });

        if (formValues) {
            try {
                const ahora = new Date();
                const nuevaCita = {
                    ...formValues,
                    fecha: `${ahora.getFullYear()}-${String(ahora.getMonth()+1).padStart(2,'0')}-${String(ahora.getDate()).padStart(2,'0')}`,
                    hora: ahora.toTimeString().substring(0, 5),
                    status: 'Agendada', 
                    timestamp: ahora.toISOString()
                };
                await addDoc(collection(db, "citas"), nuevaCita);
                Swal.fire({ title: 'Registrado', text: 'Vehículo en "Citas del Día".', icon: 'success', timer: 2500, showConfirmButton: false });
                cargarTablaRecepcion();
            } catch (e) { Swal.fire('Error', 'Fallo al guardar en BD.', 'error'); }
        }
    });
}

// INICIALIZACIÓN
cargarTablaRecepcion();