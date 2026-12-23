// js/views/citas.js — Perfil CITAS BDC Móvil (Agendar, Agenda en Vivo, Pre-picking y Rescate / Pieza Llegó)
import { db, collection, addDoc, doc, updateDoc } from '../firebase.js';
import { catalogoServicios, obtenerPrecioServicio } from '../catalogo.js';
import {
    hoyISO, proximoDiaLaboralISO, horariosParaFecha, parseISOFecha, diffDiasCalendario,
    fmtFechaCorta, escapeHTML, mxnFormat, badgeMarcaHTML, badgeEstatusHTML,
    sanitizarTelefono, construirUrlWhatsApp, abrirHoja, cerrarHoja, confirmarAccion, mostrarToast
} from '../core.js';

let fechaAgenda = hoyISO();
let modoPrepick = 'hoy';
let busquedaPrepick = '';

export function renderCitasView(root, ctx) {
    const { state } = ctx;
    if (state.tab === 'nueva') renderNuevaCita(root, ctx);
    else if (state.tab === 'agenda') renderAgenda(root, ctx);
    else if (state.tab === 'prepick') renderPrepick(root, ctx);
    else if (state.tab === 'rescate') renderRescate(root, ctx);
}

function renderNuevaCita(root, ctx) {
    const { state } = ctx;
    const marcaIni = state.marca === 'GWM' ? 'GWM' : 'GAC';

    root.innerHTML = `
        <form id="mCitaForm" class="m-card m-stack">
            <div class="m-card-head" style="margin-bottom:0;">
                <h2 class="m-card-title">Nueva Cita de Servicio</h2>
                <span class="m-status-pill">Lun–Sáb</span>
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

            <div class="m-field oculto" id="mcBoxDesc">
                <label for="mcDesc">Falla / Trabajo Solicitado *</label>
                <textarea id="mcDesc" class="m-textarea" placeholder="Describe lo que reporta el cliente..."></textarea>
            </div>

            <div id="mcPrecioBox" class="m-price-box oculto"></div>

            <div class="m-field">
                <label for="mcFecha">Fecha de Cita (Lun–Sáb) *</label>
                <input type="date" id="mcFecha" class="m-input" min="${hoyISO()}" value="${proximoDiaLaboralISO()}" required>
            </div>

            <div class="m-field">
                <label for="mcHora">Hora Disponible *</label>
                <select id="mcHora" class="m-select" required></select>
            </div>

            <div class="m-stack" style="margin-top:4px;">
                <button type="submit" data-mode="wa" class="m-btn m-btn-wa m-btn-lg m-btn-full">💬 Guardar + Enviar WhatsApp</button>
                <button type="submit" data-mode="save" class="m-btn m-btn-dark m-btn-full">💾 Guardar Cita</button>
            </div>
        </form>
    `;

    const selMarca = root.querySelector('#mcMarca');
    const selMod = root.querySelector('#mcModelo');
    const selKm = root.querySelector('#mcKm');
    const chkM = root.querySelector('#mcMant');
    const chkR = root.querySelector('#mcRep');
    const chkD = root.querySelector('#mcDiag');
    const chkG = root.querySelector('#mcGar');
    const boxKm = root.querySelector('#mcBoxKm');
    const boxDesc = root.querySelector('#mcBoxDesc');
    const txtDesc = root.querySelector('#mcDesc');
    const precioBox = root.querySelector('#mcPrecioBox');
    const inpFecha = root.querySelector('#mcFecha');
    const selHora = root.querySelector('#mcHora');
    const inpVin = root.querySelector('#mcVin');
    const lblVin = root.querySelector('#mcVinCnt');
    const inpTel = root.querySelector('#mcTel');

    const poblarCat = (m) => {
        const cat = catalogoServicios[m] || catalogoServicios.GAC;
        selMod.innerHTML = '<option value="">Seleccione modelo...</option>' + cat.modelos.map(x => `<option value="${escapeHTML(x)}">${escapeHTML(x)}</option>`).join('');
        selKm.innerHTML = '<option value="">Seleccione kilometraje...</option>' + cat.kms.map(k => `<option value="${k}">${k.toLocaleString()} KM</option>`).join('');
        evalForm();
    };

    const evalForm = () => {
        const isM = chkM.checked;
        const pideD = chkR.checked || chkD.checked || chkG.checked;
        boxKm.classList.toggle('oculto', !isM);
        selKm.required = isM;
        boxDesc.classList.toggle('oculto', !pideD);
        txtDesc.required = pideD;

        if (!isM && !pideD) { precioBox.classList.add('oculto'); return; }
        precioBox.classList.remove('oculto');
        const p = (isM && selMod.value && selKm.value) ? obtenerPrecioServicio(selMarca.value, selMod.value, Number(selKm.value)) : 0;
        if (chkG.checked && !isM) precioBox.innerHTML = 'Estimado: <strong>Garantía ($0 sujeto a dictamen)</strong>';
        else if (p > 0 && pideD) precioBox.innerHTML = `Estimado: <strong>${mxnFormat.format(p)} + Revisión</strong>`;
        else if (p > 0) precioBox.innerHTML = `Estimado: <strong>${mxnFormat.format(p)} MXN</strong>`;
        else precioBox.innerHTML = 'Estimado: <strong>Por definir en revisión técnica</strong>';
    };

    const poblarHoras = (fStr) => {
        const slots = horariosParaFecha(fStr);
        if (!slots.length) {
            selHora.innerHTML = '<option value="">Domingo cerrado</option>';
            return;
        }
        const ocupadas = new Set(state.citas.filter(c => c.fecha === fStr && c.status !== 'No Show' && c.status !== 'Cancelada').map(c => c.hora));
        const ahora = new Date();
        const esHoy = fStr === hoyISO();
        const hNow = `${String(ahora.getHours()).padStart(2, '0')}:${String(ahora.getMinutes()).padStart(2, '0')}`;
        selHora.innerHTML = '<option value="">Seleccione hora...</option>' + slots.map(h => {
            const pas = esHoy && h <= hNow;
            const ocu = ocupadas.has(h);
            return `<option value="${h}" ${(pas || ocu) ? 'disabled' : ''}>${h}${pas ? ' — Pasada' : (ocu ? ' — Ocupada' : ' — Disponible')}</option>`;
        }).join('');
    };

    selMarca.addEventListener('change', () => poblarCat(selMarca.value));
    [chkM, chkR, chkD, chkG, selMod, selKm].forEach(el => el.addEventListener('change', evalForm));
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
        const dup = state.citas.find(c => c.vin === vin && c.status !== 'No Show' && c.status !== 'Entregado' && Math.abs(diffDiasCalendario(c.fecha, fSel)) <= 10);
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
        const etiquetas = [];
        const detalles = [];
        if (chkM.checked) { precio = obtenerPrecioServicio(marca, modelo, km); etiquetas.push('🟢'); detalles.push(`Mant. ${km.toLocaleString()} km`); }
        if (chkR.checked) etiquetas.push('🟡');
        if (chkD.checked) etiquetas.push('🔴');
        if (chkG.checked) detalles.push('Garantía');
        if (txtDesc.value.trim()) detalles.push(txtDesc.value.trim());

        const nuevaCita = {
            marca, modelo, kmServicio: km, nombreCliente: cliente, vin, placas, telefono,
            etiquetas, esGarantia: chkG.checked, detalle: detalles.join(' | '),
            precioServicio: precio, costoExtra: chkR.checked || chkD.checked,
            fecha: fSel, hora: hSel, metodoPago, requiereFactura: 'No', datosFacturacion: '',
            status: 'Agendada', refaccionesStatus: 'Pendiente', origen: 'CITA',
            timestamp: new Date().toISOString()
        };

        const btns = [...root.querySelectorAll('#mCitaForm button[type="submit"]')];
        btns.forEach(b => { b.disabled = true; });
        try {
            await addDoc(collection(db, 'citas'), nuevaCita);
            mostrarToast('✓ Cita guardada en la nube', 'ok');
            if (submitMode === 'wa' && telefono) {
                const costoTxt = precio > 0 ? `${mxnFormat.format(precio)} MXN` : 'Por definir en revisión';
                const msg = `Hola ${cliente}, confirmamos tu cita en *${marca} Coatzacoalcos*:\n🚗 ${modelo}\n🔧 ${nuevaCita.detalle}\n📅 ${fSel} a las ${hSel} hrs\n💰 Estimado: ${costoTxt}\n¡Te esperamos!`;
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

function renderAgenda(root, ctx) {
    const { state, filtrarPorMarca } = ctx;
    const hoy = hoyISO();
    const prox = proximoDiaLaboralISO();
    const lista = filtrarPorMarca(state.citas)
        .filter(c => c.fecha === fechaAgenda && c.status !== 'No Show')
        .sort((a, b) => (a.hora || '').localeCompare(b.hora || ''));

    root.innerHTML = `
        <div class="m-pill-row">
            <button type="button" class="m-chip ${fechaAgenda === hoy ? 'activa' : ''}" id="agHoy">Hoy</button>
            <button type="button" class="m-chip ${fechaAgenda === prox ? 'activa' : ''}" id="agProx">Próximo</button>
            <input type="date" id="agFecha" class="m-input" style="min-height:38px; width:auto; flex:1;" value="${fechaAgenda}">
        </div>
        <div class="m-muted">${lista.length} cita(s) el ${fmtFechaCorta(fechaAgenda)}</div>
        <div class="m-stack">
            ${lista.length === 0
                ? '<div class="m-card m-muted" style="text-align:center;">Sin citas para esta fecha.</div>'
                : lista.map(c => {
                    const tel = sanitizarTelefono(c.telefono);
                    const refTag = c.refaccionesStatus === 'Confirmada'
                        ? '<span class="m-badge st-terminado">✓ Ref. OK</span>'
                        : (c.refaccionesStatus === 'Rechazada' ? `<span class="m-badge st-noshow">✕ Falta: ${escapeHTML(c.refaccionesFaltante || 'pieza')}</span>` : '');
                    return `<article class="m-unit-card b-info">
                        <div class="m-unit-top">
                            <strong>${escapeHTML(c.hora || 'S/H')} · ${escapeHTML(c.nombreCliente || '')}</strong>
                            <div style="display:flex; gap:4px;">${badgeMarcaHTML(c.marca)} ${badgeEstatusHTML(c.status)}</div>
                        </div>
                        <div class="m-unit-meta">
                            <span>${escapeHTML(c.modelo || '')} · ${escapeHTML(c.placas || 'S/P')}</span>
                            <span>…${escapeHTML((c.vin || '').slice(-6))}</span>
                        </div>
                        <div class="m-unit-detail">${(c.etiquetas || []).join('')} ${escapeHTML(c.detalle || '—')}</div>
                        ${refTag ? `<div>${refTag}</div>` : ''}
                        ${tel ? `<div class="m-row-btns">
                            <a class="m-btn m-btn-soft m-btn-sm" href="tel:${encodeURIComponent(tel)}">📞 Llamar</a>
                            <a class="m-btn m-btn-wa m-btn-sm" target="_blank" rel="noopener" href="${construirUrlWhatsApp(tel)}">💬 WhatsApp</a>
                        </div>` : ''}
                    </article>`;
                }).join('')}
        </div>
    `;

    root.querySelector('#agHoy').addEventListener('click', () => { fechaAgenda = hoy; renderAgenda(root, ctx); });
    root.querySelector('#agProx').addEventListener('click', () => { fechaAgenda = prox; renderAgenda(root, ctx); });
    root.querySelector('#agFecha').addEventListener('change', (e) => { if (e.target.value) { fechaAgenda = e.target.value; renderAgenda(root, ctx); } });
}

function renderPrepick(root, ctx) {
    const { state, filtrarPorMarca } = ctx;
    const fechaObj = modoPrepick === 'hoy' ? hoyISO() : proximoDiaLaboralISO();
    const q = busquedaPrepick.trim().toLowerCase();
    const lista = filtrarPorMarca(state.citas)
        .filter(c => c.fecha === fechaObj && c.status !== 'No Show')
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
                        <div style="display:flex; justify-content:space-between; align-items:center;">
                            <span class="m-badge ${stRef === 'Confirmada' ? 'st-terminado' : (stRef === 'Rechazada' ? 'st-noshow' : 'st-agendada')}">
                                ${stRef === 'Confirmada' ? '✓ Ref. Confirmada' : (stRef === 'Rechazada' ? '✕ Rechazada' : '⏳ Pendiente Ref.')}
                            </span>
                            ${badgeEstatusHTML(c.status)}
                        </div>
                        ${c.refaccionesFaltante ? `<div style="color:var(--err); font-size:0.78rem; font-weight:700;">Falta: ${escapeHTML(c.refaccionesFaltante)}</div>` : ''}
                    </article>`;
                }).join('')}
        </div>
    `;

    root.querySelectorAll('[data-pp]').forEach(b => b.addEventListener('click', () => { modoPrepick = b.dataset.pp; renderPrepick(root, ctx); }));
    root.querySelector('#ppBuscar').addEventListener('input', (e) => { busquedaPrepick = e.target.value; renderPrepick(root, ctx); });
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
                                <button type="button" class="m-btn m-btn-dark m-btn-sm" data-reag="${c.id}" data-ns="0">📅 Citar</button>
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
                                <button type="button" class="m-btn m-btn-dark m-btn-sm" data-reag="${c.id}" data-ns="1">📅 Reagendar</button>
                            </div>
                        </div>`;
                    }).join('')}
            </div>
        </div>
    `;

    root.querySelectorAll('[data-reag]').forEach(btn => {
        btn.addEventListener('click', () => abrirHojaReagendar(btn.dataset.reag, btn.dataset.ns === '1', state));
    });
}

function abrirHojaReagendar(docId, esNS, state) {
    const prox = proximoDiaLaboralISO();
    abrirHoja({
        titulo: esNS ? 'Reagendar No Show' : 'Citar Regreso (Pieza Llegó)',
        bodyHTML: `
            <div class="m-stack">
                <div class="m-field">
                    <label for="rgFecha">Nueva Fecha (Lun–Sáb)</label>
                    <input type="date" id="rgFecha" class="m-input" min="${hoyISO()}" value="${prox}">
                </div>
                <div class="m-field">
                    <label for="rgHora">Hora Disponible</label>
                    <select id="rgHora" class="m-select"></select>
                </div>
                <button type="button" id="rgOk" class="m-btn m-btn-dark m-btn-lg m-btn-full">✓ Confirmar Fecha</button>
            </div>`,
        onMount: (body) => {
            const fEl = body.querySelector('#rgFecha');
            const hEl = body.querySelector('#rgHora');
            const cargarH = (f) => {
                const slots = horariosParaFecha(f);
                if (!slots.length) { hEl.innerHTML = '<option value="">Domingo cerrado</option>'; return; }
                const ocupadas = new Set(state.citas.filter(c => c.id !== docId && c.fecha === f && c.status !== 'No Show' && c.status !== 'Cancelada').map(c => c.hora));
                const ahora = new Date();
                const esHoy = f === hoyISO();
                const hNow = `${String(ahora.getHours()).padStart(2, '0')}:${String(ahora.getMinutes()).padStart(2, '0')}`;
                hEl.innerHTML = slots.map(h => {
                    const dis = (esHoy && h <= hNow) || ocupadas.has(h);
                    return `<option value="${h}" ${dis ? 'disabled' : ''}>${h}${dis ? ' — No disp.' : ' — Disponible'}</option>`;
                }).join('');
                const first = [...hEl.options].find(o => !o.disabled);
                if (first) hEl.value = first.value;
            };
            cargarH(fEl.value);
            fEl.addEventListener('change', () => cargarH(fEl.value));

            body.querySelector('#rgOk').addEventListener('click', async (e) => {
                const f = fEl.value;
                const dt = parseISOFecha(f);
                if (!dt || dt.getDay() === 0) { mostrarToast('Domingos cerrado', 'err'); return; }
                const h = hEl.value;
                if (!h || hEl.options[hEl.selectedIndex]?.disabled) { mostrarToast('Elige una hora disponible', 'err'); return; }
                const btn = e.currentTarget;
                btn.disabled = true;
                try {
                    const payload = esNS
                        ? { fecha: f, hora: h, status: 'Agendada', reagendado: true, tuvoNoShow: true, fechaReagendo: f }
                        : { fecha: f, hora: h, status: 'Agendada', regresoPorPieza: true };
                    await updateDoc(doc(db, 'citas', docId), payload);
                    cerrarHoja();
                    mostrarToast('✓ Cita reprogramada', 'ok');
                } catch {
                    mostrarToast('Error al reprogramar', 'err');
                    btn.disabled = false;
                }
            });
        }
    });
}
