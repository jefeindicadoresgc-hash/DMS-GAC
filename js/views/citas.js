// js/views/citas.js — Perfil CITAS BDC Móvil (Agendar, Confirmación 3 PM con Speech WA, Agenda, Pre-picking y Rescate)
import { db, collection, addDoc, doc, updateDoc } from '../firebase.js';
import { abrirHojaEditarCita } from '../editar-cita.js';
import {
    catalogoServicios, obtenerPrecioServicio, obtenerPreciosServicio,
    obtenerKmsModelo, obtenerPaquetesMarca, obtenerPaqueteDefault, nombrePaqueteServicio
} from '../catalogo.js';
import {
    MOTIVOS_NOSHOW, hoyISO, proximoDiaLaboralISO, horariosParaFecha, parseISOFecha, diffDiasCalendario,
    fmtFechaCorta, fmtFechaLarga, escapeHTML, mxnFormat, badgeMarcaHTML, badgeEstatusHTML,
    badgeConfirmacionHTML, esHoraConfirmacion3PM, generarSpeechConfirmacion,
    sanitizarTelefono, construirUrlWhatsApp, abrirHoja, cerrarHoja, confirmarAccion, elegirOpcionHoja, mostrarToast
} from '../core.js';

let fechaAgenda = hoyISO();
let busquedaAgenda = '';
let modoPrepick = 'hoy';
let busquedaPrepick = '';

export function renderCitasView(root, ctx) {
    const { state } = ctx;
    if (state.tab === 'nueva') renderNuevaCita(root, ctx);
    else if (state.tab === 'confirmar') renderConfirmacion3PM(root, ctx);
    else if (state.tab === 'agenda') renderAgenda(root, ctx);
    else if (state.tab === 'prepick') renderPrepick(root, ctx);
    else if (state.tab === 'rescate') renderRescate(root, ctx);
}

function mapaHorasOcupadas(citas, fechaStr, excluirId = '') {
    const mapa = new Map();
    citas.forEach(c => {
        if (c.id !== excluirId && c.fecha === fechaStr && c.status !== 'No Show' && c.status !== 'Cancelada' && c.hora) {
            mapa.set(c.hora, c.marca || 'OCUP');
        }
    });
    return mapa;
}

function renderNuevaCita(root, ctx) {
    const { state } = ctx;
    const marcaIni = state.marca === 'GWM' ? 'GWM' : 'GAC';
    const prox = proximoDiaLaboralISO();
    const pendConfirm = ctx.filtrarPorMarca(state.citas).filter(c => c.fecha === prox && c.status === 'Agendada' && c.confirmacionStatus !== 'Confirmada').length;

    root.innerHTML = `
        ${esHoraConfirmacion3PM() && pendConfirm > 0 ? `<button type="button" id="banner3pmCitas" class="m-alert-item a-warn" style="margin-bottom:2px;">
            <div>
                <div style="font-weight:800; font-size:0.86rem;">🕒 Confirmación 3:00 PM pendiente (${pendConfirm})</div>
                <div class="m-muted">Toca aquí para enviar Speech WhatsApp y confirmar citas de mañana (${fmtFechaCorta(prox)}).</div>
            </div>
            <span style="font-weight:800; font-size:1.1rem;">›</span>
        </button>` : ''}

        <form id="mCitaForm" class="m-card m-stack">
            <div class="m-card-head" style="margin-bottom:0;">
                <h2 class="m-card-title">Nueva Cita de Servicio</h2>
                <span class="m-status-pill">Cada 30 min · GAC/GWM</span>
            </div>

            <div class="m-field">
                <label for="mcMarca">Marca *</label>
                <select id="mcMarca" class="m-select" ${state.marcaFija ? 'disabled' : ''}>
                    <option value="GAC" ${marcaIni === 'GAC' ? 'selected' : ''}>GAC Motor</option>
                    <option value="GWM" ${marcaIni === 'GWM' ? 'selected' : ''}>GWM</option>
                </select>
            </div>

            <div class="m-field">
                <label for="mcModelo">Modelo *</label>
                <select id="mcModelo" class="m-select" required></select>
            </div>

            <div class="m-field">
                <label for="mcCliente">Nombre Completo del Cliente *</label>
                <input type="text" id="mcCliente" class="m-input" autocomplete="name" required placeholder="Ej. Juan Pérez López">
            </div>

            <div class="m-field">
                <label for="mcVin"><span>VIN (17 caracteres) *</span><span id="mcVinCnt">0/17</span></label>
                <input type="text" id="mcVin" class="m-input" minlength="17" maxlength="17" autocapitalize="characters" autocomplete="off" required style="text-transform:uppercase;" placeholder="17 dígitos">
            </div>

            <div class="m-field">
                <label for="mcPlacas">Placas (Opcional)</label>
                <input type="text" id="mcPlacas" class="m-input" autocapitalize="characters" style="text-transform:uppercase;" placeholder="Ej. YXX-123-A">
            </div>

            <div class="m-field">
                <label for="mcTel">WhatsApp (10 dígitos) *</label>
                <input type="tel" id="mcTel" class="m-input" inputmode="numeric" minlength="10" maxlength="10" required placeholder="9211234567">
            </div>

            <div class="m-field">
                <label for="mcPago">Método de Pago</label>
                <select id="mcPago" class="m-select">
                    <option value="Efectivo">Efectivo</option>
                    <option value="Tarjeta">Tarjeta</option>
                    <option value="Transferencia">Transferencia</option>
                    <option value="Garantía">Garantía</option>
                </select>
            </div>

            <div class="m-field">
                <label>Tipo de Servicio *</label>
                <div class="m-check-grid">
                    <label class="m-check-tile"><input type="checkbox" id="mcMant"> 🟢 Mant.</label>
                    <label class="m-check-tile"><input type="checkbox" id="mcRep"> 🟡 Rep.</label>
                    <label class="m-check-tile"><input type="checkbox" id="mcDiag"> 🔴 Diag.</label>
                    <label class="m-check-tile"><input type="checkbox" id="mcGar"> 🛡️ Garantía</label>
                </div>
            </div>

            <div class="m-field oculto" id="mcBoxKm">
                <label for="mcKm">Kilometraje del Servicio *</label>
                <select id="mcKm" class="m-select"></select>
            </div>

            <div class="m-field oculto" id="mcBoxPaquete">
                <label>Paquete de Servicio *</label>
                <div class="m-pkg-grid" id="mcPkgGrid"></div>
            </div>

            <div class="m-field oculto" id="mcBoxDesc">
                <label for="mcDesc">Falla / Trabajo Solicitado *</label>
                <textarea id="mcDesc" class="m-textarea" placeholder="Describe lo que reporta el cliente..."></textarea>
            </div>

            <div id="mcPrecioBox" class="m-price-box oculto"></div>

            <div class="m-field">
                <label for="mcFecha">Fecha de Cita (Lun–Sáb) *</label>
                <input type="date" id="mcFecha" class="m-input" min="${hoyISO()}" value="${prox}" required>
            </div>

            <div class="m-field">
                <label for="mcHora">Hora Disponible (1 Técnico compartido) *</label>
                <select id="mcHora" class="m-select" required></select>
            </div>

            <div class="m-stack" style="margin-top:4px;">
                <button type="submit" data-mode="wa" class="m-btn m-btn-wa m-btn-lg m-btn-full">💬 Guardar + Enviar WhatsApp</button>
                <button type="submit" data-mode="save" class="m-btn m-btn-dark m-btn-full">💾 Guardar Cita</button>
            </div>
        </form>
    `;

    root.querySelector('#banner3pmCitas')?.addEventListener('click', () => ctx.cambiarTab('confirmar'));

    const selMarca = root.querySelector('#mcMarca');
    const selMod = root.querySelector('#mcModelo');
    const selKm = root.querySelector('#mcKm');
    const chkM = root.querySelector('#mcMant');
    const chkR = root.querySelector('#mcRep');
    const chkD = root.querySelector('#mcDiag');
    const chkG = root.querySelector('#mcGar');
    const boxKm = root.querySelector('#mcBoxKm');
    const boxPaq = root.querySelector('#mcBoxPaquete');
    const pkgGrid = root.querySelector('#mcPkgGrid');
    const boxDesc = root.querySelector('#mcBoxDesc');
    const txtDesc = root.querySelector('#mcDesc');
    const precioBox = root.querySelector('#mcPrecioBox');
    const inpFecha = root.querySelector('#mcFecha');
    const selHora = root.querySelector('#mcHora');
    const inpVin = root.querySelector('#mcVin');
    const lblVin = root.querySelector('#mcVinCnt');
    const inpTel = root.querySelector('#mcTel');

    let paqueteSel = obtenerPaqueteDefault(marcaIni) || 'paquete2';

    const poblarKms = (m, mod) => {
        const prev = selKm.value;
        const lista = obtenerKmsModelo(m, mod);
        selKm.innerHTML = '<option value="">Seleccione kilometraje...</option>' +
            lista.map(k => `<option value="${k.km}">${escapeHTML(k.etiqueta)}</option>`).join('');
        if (prev && lista.some(k => String(k.km) === String(prev))) selKm.value = prev;
    };

    const poblarCat = (m) => {
        const cat = catalogoServicios[m] || catalogoServicios.GAC;
        selMod.innerHTML = '<option value="">Seleccione modelo...</option>' + cat.modelos.map(x => `<option value="${escapeHTML(x)}">${escapeHTML(x)}</option>`).join('');
        paqueteSel = obtenerPaqueteDefault(m) || 'paquete2';
        poblarKms(m, '');
        evalForm();
    };

    const evalForm = () => {
        const isM = chkM.checked;
        const pideD = chkR.checked || chkD.checked || chkG.checked;
        const marca = selMarca.value;
        const modelo = selMod.value;
        const km = Number(selKm.value) || 0;
        const paquetes = obtenerPaquetesMarca(marca);

        boxKm.classList.toggle('oculto', !isM);
        selKm.required = isM;
        boxDesc.classList.toggle('oculto', !pideD);
        txtDesc.required = pideD;

        const preciosObj = (isM && modelo && km) ? obtenerPreciosServicio(marca, modelo, km) : null;
        const mostrarPaquetes = isM && paquetes.length > 1 && preciosObj && preciosObj.paquete1 != null && preciosObj.paquete2 != null;
        boxPaq.classList.toggle('oculto', !mostrarPaquetes);

        if (mostrarPaquetes) {
            if (!paquetes.some(pq => pq.id === paqueteSel)) {
                paqueteSel = obtenerPaqueteDefault(marca) || paquetes[paquetes.length - 1].id;
            }
            pkgGrid.innerHTML = paquetes.map(pq => {
                const activo = pq.id === paqueteSel;
                const val = Number(preciosObj[pq.id]) || 0;
                return `<button type="button" class="m-pkg-card ${activo ? 'activa' : ''}" data-pkg="${pq.id}">
                    <span class="pkg-top"><span>${escapeHTML(pq.nombre)}</span><span>${activo ? '✓' : ''}</span></span>
                    <span class="pkg-price">${mxnFormat.format(val)}</span>
                </button>`;
            }).join('');
        } else {
            pkgGrid.innerHTML = '';
        }

        if (!isM && !pideD) { precioBox.classList.add('oculto'); return; }
        precioBox.classList.remove('oculto');
        const p = (isM && modelo && km) ? obtenerPrecioServicio(marca, modelo, km, paqueteSel) : 0;
        const lblPaq = mostrarPaquetes ? ` · ${nombrePaqueteServicio(marca, paqueteSel)}` : '';
        if (chkG.checked && !isM) precioBox.innerHTML = 'Estimado: <strong>Garantía ($0 sujeto a dictamen)</strong>';
        else if (p > 0 && pideD) precioBox.innerHTML = `Estimado${escapeHTML(lblPaq)}: <strong>${mxnFormat.format(p)} + Revisión</strong>`;
        else if (p > 0) precioBox.innerHTML = `Estimado${escapeHTML(lblPaq)}: <strong>${mxnFormat.format(p)} MXN</strong>`;
        else precioBox.innerHTML = 'Estimado: <strong>Por definir en revisión técnica</strong>';
    };

    pkgGrid.addEventListener('click', (ev) => {
        const btn = ev.target.closest('[data-pkg]');
        if (!btn) return;
        paqueteSel = btn.dataset.pkg;
        evalForm();
    });

    const poblarHoras = (fStr) => {
        const slots = horariosParaFecha(fStr);
        if (!slots.length) {
            selHora.innerHTML = '<option value="">Domingo cerrado</option>';
            return;
        }
        const ocupadas = mapaHorasOcupadas(state.citas, fStr);
        const ahora = new Date();
        const esHoy = fStr === hoyISO();
        const hNow = `${String(ahora.getHours()).padStart(2, '0')}:${String(ahora.getMinutes()).padStart(2, '0')}`;
        selHora.innerHTML = '<option value="">Seleccione hora...</option>' + slots.map(h => {
            const pas = esHoy && h <= hNow;
            const marcaOcu = ocupadas.get(h);
            return `<option value="${h}" ${(pas || marcaOcu) ? 'disabled' : ''}>${h}${pas ? ' — Pasada' : (marcaOcu ? ` — Ocupada (${marcaOcu})` : ' — Disponible')}</option>`;
        }).join('');
    };

    selMarca.addEventListener('change', () => poblarCat(selMarca.value));
    selMod.addEventListener('change', () => { poblarKms(selMarca.value, selMod.value); evalForm(); });
    [chkM, chkR, chkD, chkG, selKm].forEach(el => el.addEventListener('change', evalForm));
    inpFecha.addEventListener('change', () => poblarHoras(inpFecha.value));

    inpVin.addEventListener('input', () => {
        const v = inpVin.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 17);
        inpVin.value = v;
        lblVin.textContent = `${v.length}/17`;
        lblVin.style.color = v.length === 17 ? 'var(--ok)' : 'var(--muted)';
    });
    inpTel.addEventListener('input', () => { inpTel.value = sanitizarTelefono(inpTel.value); });

    poblarCat(marcaIni);
    poblarHoras(inpFecha.value);

    let submitMode = 'wa';
    root.querySelectorAll('#mCitaForm button[type="submit"]').forEach(b => {
        b.addEventListener('click', () => { submitMode = b.dataset.mode; });
    });

    root.querySelector('#mCitaForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!chkM.checked && !chkR.checked && !chkD.checked && !chkG.checked) {
            mostrarToast('Marca al menos un tipo de servicio', 'err');
            return;
        }
        const fSel = inpFecha.value;
        const dt = parseISOFecha(fSel);
        if (!dt || dt.getDay() === 0) {
            mostrarToast('Domingos cerrado. Elige de Lunes a Sábado.', 'err');
            return;
        }
        const hSel = selHora.value;
        if (!hSel) { mostrarToast('Selecciona una hora disponible', 'err'); return; }

        const vin = inpVin.value.toUpperCase().trim();
        const dup = state.citas.find(c => c.vin === vin && c.status !== 'No Show' && c.status !== 'Cancelada' && c.status !== 'Entregado' && Math.abs(diffDiasCalendario(c.fecha, fSel)) <= 10);
        if (dup) {
            const okDup = await confirmarAccion({
                titulo: 'VIN ya agendado',
                mensaje: `Este VIN ya tiene cita el ${dup.fecha} (${dup.status}). ¿Registrar de todos modos?`,
                textoOk: 'Sí, registrar'
            });
            if (!okDup) return;
        }

        const marca = selMarca.value;
        const modelo = selMod.value;
        const km = Number(selKm.value) || 0;
        const cliente = root.querySelector('#mcCliente').value.trim();
        const placas = root.querySelector('#mcPlacas').value.toUpperCase().trim();
        const telefono = sanitizarTelefono(inpTel.value);
        const metodoPago = root.querySelector('#mcPago').value;

        let precio = 0;
        let paqId = '';
        let paqNombre = '';
        const etiquetas = [];
        const detalles = [];
        if (chkM.checked) {
            const tienePaquetes = obtenerPaquetesMarca(marca).length > 1;
            paqId = tienePaquetes ? (paqueteSel || obtenerPaqueteDefault(marca)) : '';
            paqNombre = paqId ? nombrePaqueteServicio(marca, paqId) : '';
            precio = obtenerPrecioServicio(marca, modelo, km, paqId);
            etiquetas.push('🟢');
            detalles.push(paqNombre ? `Mant. ${km.toLocaleString()} km · ${paqNombre}` : `Mant. ${km.toLocaleString()} km`);
        }
        if (chkR.checked) etiquetas.push('🟡');
        if (chkD.checked) etiquetas.push('🔴');
        if (chkG.checked) detalles.push('Garantía');
        if (txtDesc.value.trim()) detalles.push(txtDesc.value.trim());

        const nuevaCita = {
            marca, modelo, kmServicio: km, paqueteServicioId: paqId, paqueteServicio: paqNombre,
            nombreCliente: cliente, vin, placas, telefono,
            etiquetas, esGarantia: chkG.checked, detalle: detalles.join(' | '),
            precioServicio: precio, costoExtra: chkR.checked || chkD.checked,
            fecha: fSel, hora: hSel, metodoPago, requiereFactura: 'No', datosFacturacion: '',
            status: 'Agendada', confirmacionStatus: 'Pendiente', refaccionesStatus: 'Pendiente', origen: 'CITA',
            timestamp: new Date().toISOString()
        };

        const btns = [...root.querySelectorAll('#mCitaForm button[type="submit"]')];
        btns.forEach(b => { b.disabled = true; });
        try {
            await addDoc(collection(db, 'citas'), nuevaCita);
            mostrarToast('✓ Cita guardada en la nube', 'ok');
            if (submitMode === 'wa' && telefono) {
                const costoTxt = precio > 0 ? `${mxnFormat.format(precio)} MXN` : 'Por definir en revisión';
                const msg = `Hola ${cliente}, registramos tu cita en *${marca} Coatzacoalcos*:\n🚗 ${modelo}\n🔧 ${nuevaCita.detalle}\n📅 ${fmtFechaLarga(fSel)} a las ${hSel} hrs\n💰 Estimado: ${costoTxt}\n📌 Te recomendamos llegar 10 min antes y traer tu póliza de servicio y tarjeta de circulación.\n¡Te esperamos!`;
                const url = construirUrlWhatsApp(telefono, msg);
                const w = window.open(url, '_blank', 'noopener');
                if (!w) window.location.href = url;
            }
            fechaAgenda = fSel;
            ctx.cambiarTab('agenda');
        } catch (err) {
            console.error(err);
            mostrarToast('Error al guardar cita', 'err');
            btns.forEach(b => { b.disabled = false; });
        }
    });
}

// ================= CONFIRMACIÓN DE CITAS 3:00 PM (DÍA ANTERIOR) =================
function renderConfirmacion3PM(root, ctx) {
    const { state, filtrarPorMarca } = ctx;
    const prox = proximoDiaLaboralISO();
    const citasProx = filtrarPorMarca(state.citas)
        .filter(c => c.fecha === prox && c.status === 'Agendada')
        .sort((a, b) => {
            const orden = { Pendiente: 0, Enviado: 1, Confirmada: 2 };
            const oa = orden[a.confirmacionStatus || 'Pendiente'] ?? 0;
            const ob = orden[b.confirmacionStatus || 'Pendiente'] ?? 0;
            return oa - ob || (a.hora || '').localeCompare(b.hora || '');
        });

    const total = citasProx.length;
    const confirmadas = citasProx.filter(c => c.confirmacionStatus === 'Confirmada').length;
    const enviadas = citasProx.filter(c => c.confirmacionStatus === 'Enviado').length;
    const pendientes = total - confirmadas;
    const es3pm = esHoraConfirmacion3PM();
    const marcaLbl = state.marca === 'GLOBAL' ? 'GAC & GWM' : state.marca;

    root.innerHTML = `
        <div class="m-card" style="${es3pm && pendientes > 0 ? 'background:var(--warn-bg); border-color:#eed492;' : ''}">
            <div class="m-card-head" style="margin-bottom:4px;">
                <h2 class="m-card-title">🕒 Confirmación 3:00 PM · ${escapeHTML(marcaLbl)}</h2>
                <span class="m-status-pill" style="color:${pendientes === 0 ? 'var(--ok)' : 'var(--err)'};">${confirmadas}/${total} conf.</span>
            </div>
            <div class="m-muted">
                Citas para <strong>${escapeHTML(fmtFechaLarga(prox))}</strong>. Envía el speech por WhatsApp y confirma asistencia cuando responda el cliente.
            </div>
        </div>

        <div class="m-kpi-grid cols-3">
            <div class="m-kpi"><div class="m-kpi-lbl">Por Confirmar</div><div class="m-kpi-val" style="color:${pendientes ? 'var(--err)' : 'var(--ok)'};">${pendientes}</div></div>
            <div class="m-kpi"><div class="m-kpi-lbl">WA Enviado</div><div class="m-kpi-val" style="color:var(--info);">${enviadas}</div></div>
            <div class="m-kpi"><div class="m-kpi-lbl">Confirmadas</div><div class="m-kpi-val" style="color:var(--ok);">${confirmadas}</div></div>
        </div>

        <div class="m-stack">
            ${total === 0
                ? `<div class="m-card m-muted" style="text-align:center; padding:24px;">No hay citas agendadas de ${escapeHTML(marcaLbl)} para ${fmtFechaCorta(prox)}.</div>`
                : citasProx.map(c => {
                    const st = c.confirmacionStatus || 'Pendiente';
                    const tel = sanitizarTelefono(c.telefono);
                    const clsB = st === 'Confirmada' ? 'b-ok' : (st === 'Enviado' ? 'b-info' : 'b-warn');
                    const refTag = c.refaccionesStatus === 'Rechazada'
                        ? `<div style="color:var(--err); font-size:0.78rem; font-weight:700;">⚠️ Refacciones rechazó: ${escapeHTML(c.refaccionesFaltante || 'Falta pieza')} — considera reagendar</div>`
                        : (c.refaccionesStatus === 'Confirmada' ? '<div style="color:var(--ok); font-size:0.75rem; font-weight:700;">✓ Refacciones listas (Pre-picking OK)</div>' : '');

                    return `<article class="m-unit-card ${clsB}">
                        <div class="m-unit-top">
                            <strong>${escapeHTML(c.hora || 'S/H')} · ${escapeHTML(c.nombreCliente || '')}</strong>
                            <div style="display:flex; gap:4px; flex-wrap:wrap;">${badgeMarcaHTML(c.marca)} ${badgeConfirmacionHTML(c)}</div>
                        </div>
                        <div class="m-unit-meta">
                            <span><strong>${escapeHTML(c.modelo || '')}</strong> · ${escapeHTML(c.placas || 'S/P')}</span>
                            <span>${tel ? escapeHTML(tel) : 'Sin tel.'}</span>
                        </div>
                        <div class="m-unit-detail">${(c.etiquetas || []).join('')} ${escapeHTML(c.detalle || '—')}</div>
                        ${refTag}
                        <div class="m-row-btns">
                            ${tel ? `<button type="button" class="m-btn m-btn-wa m-btn-sm" data-cf-act="speech" data-id="${c.id}">💬 Enviar Speech WA</button>` : ''}
                            ${tel ? `<a class="m-btn m-btn-soft m-btn-sm" href="tel:${encodeURIComponent(tel)}">📞 Llamar</a>` : ''}
                        </div>
                        <div class="m-row-btns">
                            ${st !== 'Confirmada'
                                ? `<button type="button" class="m-btn m-btn-ok m-btn-sm" data-cf-act="confirmar" data-id="${c.id}">✅ Cliente Confirmó</button>`
                                : `<button type="button" class="m-btn m-btn-soft m-btn-sm" data-cf-act="pendiente" data-id="${c.id}">↩ Quitar Confirm.</button>`}
                            <button type="button" class="m-btn m-btn-soft m-btn-sm" data-cf-act="reagendar" data-id="${c.id}">📅 Reagendar</button>
                            ${state.rol === 'LIDER' ? `<button type="button" class="m-btn m-btn-dark m-btn-sm" data-cf-act="editar" data-id="${c.id}">✏️ Editar</button>` : ''}
                            <button type="button" class="m-btn m-btn-err m-btn-sm" data-cf-act="cancelar" data-id="${c.id}">✕ Canceló</button>
                        </div>
                    </article>`;
                }).join('')}
        </div>
    `;

    root.querySelectorAll('[data-cf-act]').forEach(btn => {
        btn.addEventListener('click', async () => {
            const cita = state.citas.find(c => c.id === btn.dataset.id);
            if (!cita) return;
            const act = btn.dataset.cfAct;

            if (act === 'editar') {
                abrirHojaEditarCita(cita, state);
                return;
            }
            if (act === 'speech') {
                const speech = generarSpeechConfirmacion(cita);
                const url = construirUrlWhatsApp(cita.telefono, speech);
                if (!url) { mostrarToast('Esta cita no tiene teléfono válido', 'err'); return; }
                // Abrir WhatsApp directo en el mismo gesto del clic para evitar bloqueo de pop-up
                const w = window.open(url, '_blank', 'noopener');
                if (!w) window.location.href = url;
                if ((cita.confirmacionStatus || 'Pendiente') === 'Pendiente') {
                    try {
                        await updateDoc(doc(db, 'citas', cita.id), {
                            confirmacionStatus: 'Enviado',
                            confirmacionEnviadaAt: new Date().toISOString()
                        });
                    } catch {}
                }
                mostrarToast('💬 Speech abierto en WhatsApp', 'ok');
            } else if (act === 'confirmar') {
                try {
                    await updateDoc(doc(db, 'citas', cita.id), {
                        confirmacionStatus: 'Confirmada',
                        confirmacionAt: new Date().toISOString(),
                        confirmacionPor: state.usuario || 'Citas'
                    });
                    mostrarToast('✅ Asistencia confirmada para mañana', 'ok');
                } catch { mostrarToast('Error al confirmar', 'err'); }
            } else if (act === 'pendiente') {
                try {
                    await updateDoc(doc(db, 'citas', cita.id), { confirmacionStatus: 'Pendiente' });
                    mostrarToast('Marcada como pendiente', '');
                } catch { mostrarToast('Error al actualizar', 'err'); }
            } else if (act === 'reagendar') {
                abrirHojaReagendar(cita.id, 'reagendar', state);
            } else if (act === 'cancelar') {
                const motivo = await elegirOpcionHoja({
                    titulo: `Cancelar cita · ${cita.nombreCliente}`,
                    subtitulo: 'Se liberará este horario en la agenda',
                    opciones: MOTIVOS_NOSHOW
                });
                if (!motivo) return;
                try {
                    await updateDoc(doc(db, 'citas', cita.id), {
                        status: 'Cancelada',
                        confirmacionStatus: 'Cancelada',
                        motivoCancelacion: motivo,
                        canceladaAt: new Date().toISOString()
                    });
                    mostrarToast('Cita cancelada · horario liberado', 'err');
                } catch { mostrarToast('Error al cancelar', 'err'); }
            }
        });
    });
}

function renderAgenda(root, ctx) {
    const { state, filtrarPorMarca } = ctx;
    const hoy = hoyISO();
    const prox = proximoDiaLaboralISO();
    const esLider = state.rol === 'LIDER';
    const q = busquedaAgenda.trim().toLowerCase();

    let lista = filtrarPorMarca(state.citas)
        .filter(c => c.status !== 'No Show' && c.status !== 'Cancelada');

    if (q) {
        lista = lista
            .filter(c => `${c.nombreCliente || ''} ${c.telefono || ''} ${c.vin || ''} ${c.placas || ''} ${c.modelo || ''} ${c.fecha || ''}`.toLowerCase().includes(q))
            .sort((a, b) => (a.fecha || '').localeCompare(b.fecha || '') || (a.hora || '').localeCompare(b.hora || ''))
            .slice(0, 50);
    } else {
        lista = lista
            .filter(c => c.fecha === fechaAgenda)
            .sort((a, b) => (a.hora || '').localeCompare(b.hora || ''));
    }

    root.innerHTML = `
        <div class="m-pill-row">
            <button type="button" class="m-chip ${!q && fechaAgenda === hoy ? 'activa' : ''}" id="agHoy">Hoy</button>
            <button type="button" class="m-chip ${!q && fechaAgenda === prox ? 'activa' : ''}" id="agProx">Próximo</button>
            <input type="date" id="agFecha" class="m-input" style="min-height:38px; width:auto; flex:1;" value="${fechaAgenda}">
        </div>
        <input type="search" id="agBuscar" class="m-input" value="${escapeHTML(busquedaAgenda)}" placeholder="🔍 Buscar cliente, tel., placas o VIN (todas las fechas)...">
        <div class="m-muted">${lista.length} cita(s) ${q ? '(en todas las fechas)' : `el ${fmtFechaCorta(fechaAgenda)}`}</div>
        <div class="m-stack">
            ${lista.length === 0
                ? '<div class="m-card m-muted" style="text-align:center;">Sin citas para mostrar.</div>'
                : lista.map(c => {
                    const tel = sanitizarTelefono(c.telefono);
                    const puedeReagendar = c.status === 'Agendada';
                    const refTag = c.refaccionesStatus === 'Confirmada'
                        ? '<span class="m-badge st-terminado">✓ Ref. OK</span>'
                        : (c.refaccionesStatus === 'Rechazada' ? `<span class="m-badge st-noshow">✕ Falta: ${escapeHTML(c.refaccionesFaltante || 'pieza')}</span>` : '');
                    const prefHora = q ? `${fmtFechaCorta(c.fecha)} · ${escapeHTML(c.hora || 'S/H')}` : escapeHTML(c.hora || 'S/H');
                    return `<article class="m-unit-card ${c.confirmacionStatus === 'Confirmada' ? 'b-ok' : 'b-info'}">
                        <div class="m-unit-top">
                            <strong>${prefHora} · ${escapeHTML(c.nombreCliente || '')}</strong>
                            <div style="display:flex; gap:4px; flex-wrap:wrap;">${badgeMarcaHTML(c.marca)} ${badgeEstatusHTML(c.status)}</div>
                        </div>
                        <div class="m-unit-meta">
                            <span>${escapeHTML(c.modelo || '')} · ${escapeHTML(c.placas || 'S/P')}</span>
                            <span>${c.status === 'Agendada' ? badgeConfirmacionHTML(c) : `…${escapeHTML((c.vin || '').slice(-6))}`}</span>
                        </div>
                        <div class="m-unit-detail">${(c.etiquetas || []).join('')} ${escapeHTML(c.detalle || '—')}</div>
                        ${refTag ? `<div>${refTag}</div>` : ''}
                        ${(tel || puedeReagendar || esLider) ? `<div class="m-row-btns">
                            ${tel ? `<a class="m-btn m-btn-soft m-btn-sm" href="tel:${encodeURIComponent(tel)}">📞 Llamar</a>
                            <a class="m-btn m-btn-wa m-btn-sm" target="_blank" rel="noopener" href="${construirUrlWhatsApp(tel)}">💬 WhatsApp</a>` : ''}
                            ${puedeReagendar ? `<button type="button" class="m-btn m-btn-soft m-btn-sm" data-ag-reag="${c.id}">📅 Reagendar</button>` : ''}
                            ${esLider ? `<button type="button" class="m-btn m-btn-dark m-btn-sm" data-edit-cita="${c.id}">✏️ Editar</button>` : ''}
                        </div>` : ''}
                    </article>`;
                }).join('')}
        </div>
    `;

    root.querySelector('#agHoy').addEventListener('click', () => { busquedaAgenda = ''; fechaAgenda = hoy; renderAgenda(root, ctx); });
    root.querySelector('#agProx').addEventListener('click', () => { busquedaAgenda = ''; fechaAgenda = prox; renderAgenda(root, ctx); });
    root.querySelector('#agFecha').addEventListener('change', (e) => { if (e.target.value) { busquedaAgenda = ''; fechaAgenda = e.target.value; renderAgenda(root, ctx); } });
    const inpBusq = root.querySelector('#agBuscar');
    inpBusq.addEventListener('input', (e) => {
        busquedaAgenda = e.target.value;
        const pos = e.target.selectionStart;
        renderAgenda(root, ctx);
        const nuevo = root.querySelector('#agBuscar');
        if (nuevo) { nuevo.focus(); if (pos != null) nuevo.setSelectionRange(pos, pos); }
    });
    root.querySelectorAll('[data-ag-reag]').forEach(btn => {
        btn.addEventListener('click', () => abrirHojaReagendar(btn.dataset.agReag, 'reagendar', state));
    });
    root.querySelectorAll('[data-edit-cita]').forEach(btn => {
        btn.addEventListener('click', () => {
            const cita = state.citas.find(c => c.id === btn.dataset.editCita);
            if (cita) abrirHojaEditarCita(cita, state);
        });
    });
}

function renderPrepick(root, ctx) {
    const { state, filtrarPorMarca } = ctx;
    const esLider = state.rol === 'LIDER';
    const fechaObj = modoPrepick === 'hoy' ? hoyISO() : proximoDiaLaboralISO();
    const q = busquedaPrepick.trim().toLowerCase();
    const lista = filtrarPorMarca(state.citas)
        .filter(c => c.fecha === fechaObj && c.status !== 'No Show' && c.status !== 'Cancelada')
        .filter(c => !q || `${c.nombreCliente || ''} ${c.vin || ''} ${c.modelo || ''}`.toLowerCase().includes(q))
        .sort((a, b) => (a.hora || '').localeCompare(b.hora || ''));

    root.innerHTML = `
        <div class="m-pill-row">
            <button type="button" class="m-chip ${modoPrepick === 'hoy' ? 'activa' : ''}" data-pp="hoy">Hoy (${fmtFechaCorta(hoyISO())})</button>
            <button type="button" class="m-chip ${modoPrepick === 'prox' ? 'activa' : ''}" data-pp="prox">Próximo (${fmtFechaCorta(proximoDiaLaboralISO())})</button>
        </div>
        <input type="search" id="ppBuscar" class="m-input" value="${escapeHTML(busquedaPrepick)}" placeholder="Buscar cliente, VIN o modelo...">
        <div class="m-stack">
            ${lista.length === 0
                ? '<div class="m-card m-muted" style="text-align:center;">Sin unidades en Pre-picking.</div>'
                : lista.map(c => {
                    const stRef = c.refaccionesStatus || 'Pendiente';
                    const cls = stRef === 'Confirmada' ? 'b-ok' : (stRef === 'Rechazada' ? 'b-err' : 'b-info');
                    const puedeReag = c.status === 'Agendada';
                    return `<article class="m-unit-card ${cls}">
                        <div class="m-unit-top">
                            <strong>${escapeHTML(c.hora || 'S/H')} · ${escapeHTML(c.modelo || '')}</strong>
                            ${badgeMarcaHTML(c.marca)}
                        </div>
                        <div class="m-unit-meta">
                            <span>${escapeHTML(c.nombreCliente || '')}</span>
                            <span>VIN …<strong>${escapeHTML((c.vin || '').slice(-6))}</strong></span>
                        </div>
                        <div class="m-muted">${(c.etiquetas || []).join('')} ${escapeHTML(c.detalle || '')}</div>
                        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:5px;">
                            <span class="m-badge ${stRef === 'Confirmada' ? 'st-terminado' : (stRef === 'Rechazada' ? 'st-noshow' : 'st-agendada')}">
                                ${stRef === 'Confirmada' ? '✓ Ref. Confirmada' : (stRef === 'Rechazada' ? '✕ Rechazada' : '⏳ Pendiente Ref.')}
                            </span>
                            ${c.status === 'Agendada' ? badgeConfirmacionHTML(c) : badgeEstatusHTML(c.status)}
                        </div>
                        ${c.refaccionesFaltante ? `<div style="color:var(--err); font-size:0.78rem; font-weight:700;">Falta: ${escapeHTML(c.refaccionesFaltante)}</div>` : ''}
                        ${(puedeReag || esLider) ? `<div class="m-row-btns">
                            ${puedeReag ? `<button type="button" class="m-btn m-btn-soft m-btn-sm" data-pp-reag="${c.id}">📅 Reagendar</button>` : ''}
                            ${esLider ? `<button type="button" class="m-btn m-btn-dark m-btn-sm" data-edit-cita="${c.id}">✏️ Editar Cita</button>` : ''}
                        </div>` : ''}
                    </article>`;
                }).join('')}
        </div>
    `;

    root.querySelectorAll('[data-pp]').forEach(b => b.addEventListener('click', () => { modoPrepick = b.dataset.pp; renderPrepick(root, ctx); }));
    root.querySelector('#ppBuscar').addEventListener('input', (e) => { busquedaPrepick = e.target.value; renderPrepick(root, ctx); });
    root.querySelectorAll('[data-pp-reag]').forEach(btn => {
        btn.addEventListener('click', () => abrirHojaReagendar(btn.dataset.ppReag, 'reagendar', state));
    });
    root.querySelectorAll('[data-edit-cita]').forEach(btn => {
        btn.addEventListener('click', () => {
            const cita = state.citas.find(c => c.id === btn.dataset.editCita);
            if (cita) abrirHojaEditarCita(cita, state);
        });
    });
}

function renderRescate(root, ctx) {
    const { state, filtrarPorMarca } = ctx;
    const base = filtrarPorMarca(state.citas);
    const nsArr = base.filter(c => c.status === 'No Show').sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''));
    const plArr = base.filter(c => c.status === 'Pieza Llegó').sort((a, b) => (a.fecha || '').localeCompare(b.fecha || ''));

    root.innerHTML = `
        <div class="m-card">
            <div class="m-card-head">
                <h2 class="m-card-title">📦 Pieza Llegó (Por Citar)</h2>
                <span class="m-status-pill" style="color:var(--ok);">${plArr.length}</span>
            </div>
            <div class="m-stack">
                ${plArr.length === 0 ? '<div class="m-muted">Sin unidades esperando cita por llegada de pieza.</div>'
                    : plArr.map(c => {
                        const tel = sanitizarTelefono(c.telefono);
                        return `<div class="m-unit-card b-ok">
                            <div class="m-unit-top"><strong>${escapeHTML(c.numeroOrden || 'Sin OS')} · ${escapeHTML(c.nombreCliente)}</strong>${badgeMarcaHTML(c.marca)}</div>
                            <div class="m-muted">${escapeHTML(c.modelo)} · ${escapeHTML(c.placas || 'S/P')}</div>
                            <div style="color:var(--ok); font-weight:700; font-size:0.82rem;">📦 ${escapeHTML(c.notasRefacciones || c.detalle || 'Pieza lista')}</div>
                            <div class="m-row-btns">
                                ${tel ? `<a class="m-btn m-btn-soft m-btn-sm" href="tel:${encodeURIComponent(tel)}">📞 Llamar</a>
                                <a class="m-btn m-btn-wa m-btn-sm" target="_blank" rel="noopener" href="${construirUrlWhatsApp(tel)}">💬 Avisar</a>` : ''}
                                <button type="button" class="m-btn m-btn-dark m-btn-sm" data-reag="${c.id}" data-modo="pieza">📅 Citar</button>
                            </div>
                        </div>`;
                    }).join('')}
            </div>
        </div>

        <div class="m-card">
            <div class="m-card-head">
                <h2 class="m-card-title">❌ Rescate No Show</h2>
                <span class="m-status-pill" style="color:var(--err);">${nsArr.length}</span>
            </div>
            <div class="m-stack">
                ${nsArr.length === 0 ? '<div class="m-muted" style="color:var(--ok); font-weight:700;">✓ Sin clientes No Show pendientes.</div>'
                    : nsArr.map(c => {
                        const tel = sanitizarTelefono(c.telefono);
                        return `<div class="m-unit-card b-err">
                            <div class="m-unit-top"><strong style="color:var(--err);">Faltó ${fmtFechaCorta(c.fecha)} · ${escapeHTML(c.nombreCliente)}</strong>${badgeMarcaHTML(c.marca)}</div>
                            <div class="m-muted">${escapeHTML(c.modelo)} · Motivo: ${escapeHTML(c.motivoNoShow || 'No especificado')}</div>
                            <div class="m-row-btns">
                                ${tel ? `<a class="m-btn m-btn-soft m-btn-sm" href="tel:${encodeURIComponent(tel)}">📞 Llamar</a>
                                <a class="m-btn m-btn-wa m-btn-sm" target="_blank" rel="noopener" href="${construirUrlWhatsApp(tel)}">💬 WA</a>` : ''}
                                <button type="button" class="m-btn m-btn-dark m-btn-sm" data-reag="${c.id}" data-modo="rescate">📅 Reagendar</button>
                            </div>
                        </div>`;
                    }).join('')}
            </div>
        </div>
    `;

    root.querySelectorAll('[data-reag]').forEach(btn => {
        btn.addEventListener('click', () => abrirHojaReagendar(btn.dataset.reag, btn.dataset.modo || 'reagendar', state));
    });
}

function abrirHojaReagendar(docId, modo, state) {
    const cita = (state.citas || []).find(c => c.id === docId);
    const esNS = modo === 'rescate' || modo === true;
    const esPieza = modo === 'pieza';
    const prox = proximoDiaLaboralISO();
    const fechaIni = (cita?.fecha && cita.fecha >= hoyISO()) ? cita.fecha : prox;
    const tel = sanitizarTelefono(cita?.telefono || '');

    abrirHoja({
        titulo: esNS ? 'Reagendar No Show' : (esPieza ? 'Citar Regreso por Pieza' : '📅 Reagendar Cita'),
        subtitulo: cita ? `${cita.nombreCliente || ''} · Actual: ${fmtFechaCorta(cita.fecha)} ${cita.hora || ''}` : '',
        bodyHTML: `
            <div class="m-stack">
                ${cita ? `<div class="m-unit-detail"><strong>${escapeHTML(cita.marca || '')} ${escapeHTML(cita.modelo || '')}</strong> · ${escapeHTML(cita.detalle || 'Servicio')}</div>` : ''}
                <div class="m-field">
                    <label for="rgFecha">Nueva Fecha (Lun–Sáb)</label>
                    <input type="date" id="rgFecha" class="m-input" min="${hoyISO()}" value="${fechaIni}">
                </div>
                <div class="m-field">
                    <label for="rgHora">Hora Disponible (c/30 min · Agenda compartida)</label>
                    <select id="rgHora" class="m-select"></select>
                </div>
                ${tel ? `<button type="button" id="rgOkWa" class="m-btn m-btn-wa m-btn-lg m-btn-full">💬 Guardar + Avisar WhatsApp</button>` : ''}
                <button type="button" id="rgOk" class="m-btn m-btn-dark m-btn-lg m-btn-full">✓ Confirmar Nueva Fecha</button>
            </div>`,
        onMount: (body) => {
            const fEl = body.querySelector('#rgFecha');
            const hEl = body.querySelector('#rgHora');
            const cargarH = (f) => {
                const slots = horariosParaFecha(f);
                if (!slots.length) { hEl.innerHTML = '<option value="">Domingo cerrado</option>'; return; }
                const ocupadas = mapaHorasOcupadas(state.citas, f, docId);
                const ahora = new Date();
                const esHoy = f === hoyISO();
                const hNow = `${String(ahora.getHours()).padStart(2, '0')}:${String(ahora.getMinutes()).padStart(2, '0')}`;
                hEl.innerHTML = slots.map(h => {
                    const pas = esHoy && h <= hNow;
                    const marcaOcu = ocupadas.get(h);
                    const dis = pas || Boolean(marcaOcu);
                    const esActual = cita && f === cita.fecha && h === cita.hora;
                    return `<option value="${h}" ${dis ? 'disabled' : ''} ${esActual ? 'selected' : ''}>${h}${esActual ? ' — Actual' : (pas ? ' — Pasada' : (marcaOcu ? ` — Ocupada (${marcaOcu})` : ' — Disponible'))}</option>`;
                }).join('');
                if (!hEl.value || hEl.options[hEl.selectedIndex]?.disabled) {
                    const first = [...hEl.options].find(o => !o.disabled);
                    if (first) hEl.value = first.value;
                }
            };
            cargarH(fEl.value);
            fEl.addEventListener('change', () => cargarH(fEl.value));

            const guardarReagendo = async (enviarWa) => {
                const f = fEl.value;
                const dt = parseISOFecha(f);
                if (!dt || dt.getDay() === 0) { mostrarToast('Domingos cerrado', 'err'); return; }
                const h = hEl.value;
                if (!h || hEl.options[hEl.selectedIndex]?.disabled) { mostrarToast('Elige una hora disponible', 'err'); return; }

                const b1 = body.querySelector('#rgOk');
                const b2 = body.querySelector('#rgOkWa');
                if (b1) b1.disabled = true;
                if (b2) b2.disabled = true;

                try {
                    const bit = Array.isArray(cita?.bitacora) ? [...cita.bitacora] : [];
                    bit.push({
                        autor: state.usuario || 'Citas',
                        fechaHora: new Date().toLocaleString('es-MX'),
                        texto: `Cita reagendada de ${fmtFechaCorta(cita?.fecha)} ${cita?.hora || ''} a ${fmtFechaCorta(f)} ${h}`
                    });
                    const payload = {
                        fecha: f,
                        hora: h,
                        status: 'Agendada',
                        confirmacionStatus: 'Pendiente',
                        confirmacionAt: '',
                        confirmacionEnviadaAt: '',
                        reagendado: true,
                        fechaAnterior: cita?.fecha || '',
                        horaAnterior: cita?.hora || '',
                        fechaReagendo: f,
                        bitacora: bit
                    };
                    if (esNS) payload.tuvoNoShow = true;
                    if (esPieza) payload.regresoPorPieza = true;

                    await updateDoc(doc(db, 'citas', docId), payload);
                    cerrarHoja();
                    mostrarToast(`✓ Cita reagendada al ${fmtFechaCorta(f)} ${h}`, 'ok');

                    if (enviarWa && tel && cita) {
                        const marca = cita.marca || 'GAC';
                        const agencia = marca === 'GWM' ? 'GWM Coatzacoalcos' : 'GAC Motor Coatzacoalcos';
                        const msg = `Hola *${cita.nombreCliente || ''}*, confirmamos el cambio de tu cita de servicio en *${agencia}*:\n` +
                            `🚗 *Vehículo:* ${marca} ${cita.modelo || ''}\n` +
                            `🔧 *Servicio:* ${cita.detalle || 'Servicio'}\n` +
                            `📅 *Nueva fecha:* ${fmtFechaLarga(f)} a las ${h} hrs\n` +
                            `📌 Te recomendamos llegar 10 min antes y traer tu póliza de servicio y tarjeta de circulación.\n¡Te esperamos!`;
                        const url = construirUrlWhatsApp(tel, msg);
                        const w = window.open(url, '_blank', 'noopener');
                        if (!w) window.location.href = url;
                    }
                } catch {
                    mostrarToast('Error al reprogramar', 'err');
                    if (b1) b1.disabled = false;
                    if (b2) b2.disabled = false;
                }
            };

            body.querySelector('#rgOk').addEventListener('click', () => guardarReagendo(false));
            body.querySelector('#rgOkWa')?.addEventListener('click', () => guardarReagendo(true));
        }
    });
}
