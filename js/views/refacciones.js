// js/views/refacciones.js — Perfil REFACCIONES Móvil (Pre-picking, Presupuestos, Piezas en Espera y VP)
import { db, collection, doc, updateDoc, addDoc } from '../firebase.js';
import {
    MOTIVOS_VENTA_PERDIDA, hoyISO, proximoDiaLaboralISO, fmtFechaCorta,
    escapeHTML, mxnFormat, badgeMarcaHTML, badgeEstatusHTML, construirPatchCambioEstatus,
    sanitizarTelefono, construirUrlWhatsApp, abrirHoja, cerrarHoja,
    elegirOpcionHoja, pedirTextoHoja, mostrarToast
} from '../core.js';

export function renderRefaccionesView(root, ctx) {
    const { state } = ctx;
    if (state.tab === 'prepick') renderPrepickRef(root, ctx);
    else if (state.tab === 'presupuestos') renderPresupuestos(root, ctx);
    else if (state.tab === 'piezas') renderPiezasEspera(root, ctx);
    else if (state.tab === 'vp') renderVpRef(root, ctx);
}

function renderPrepickRef(root, ctx) {
    const { state, filtrarPorMarca } = ctx;
    const prox = proximoDiaLaboralISO();
    const citasProx = filtrarPorMarca(state.citas)
        .filter(c => c.fecha === prox && c.status !== 'No Show' && c.status !== 'Cancelada')
        .sort((a, b) => (a.hora || '').localeCompare(b.hora || ''));

    root.innerHTML = `
        <div class="m-card" style="padding:12px 14px;">
            <div style="display:flex; justify-content:space-between; align-items:center;">
                <strong>📦 Pre-picking Próximo Día</strong>
                <span class="m-status-pill">${fmtFechaCorta(prox)} · ${citasProx.length} cita(s)</span>
            </div>
            <div class="m-muted" style="margin-top:3px;">Confirma existencia o rechaza para alertar a Citas</div>
        </div>
        <div class="m-stack">
            ${citasProx.length === 0 ? '<div class="m-card m-muted" style="text-align:center;">Sin citas para el próximo día laboral.</div>'
                : citasProx.map(c => {
                    const st = c.refaccionesStatus || 'Pendiente';
                    const cls = st === 'Confirmada' ? 'b-ok' : (st === 'Rechazada' ? 'b-err' : 'b-warn');
                    return `<article class="m-unit-card ${cls}">
                        <div class="m-unit-top">
                            <strong>${escapeHTML(c.hora)} · ${escapeHTML(c.modelo)}</strong>
                            ${badgeMarcaHTML(c.marca)}
                        </div>
                        <div class="m-unit-meta">
                            <span>${escapeHTML(c.nombreCliente)}</span>
                            <span>VIN …<strong>${escapeHTML((c.vin || '').slice(-8))}</strong></span>
                        </div>
                        <div class="m-unit-detail">${(c.etiquetas || []).join('')} ${escapeHTML(c.detalle || '')}</div>
                        ${c.refaccionesFaltante ? `<div style="color:var(--err); font-weight:700; font-size:0.8rem;">✕ Falta: ${escapeHTML(c.refaccionesFaltante)}</div>` : ''}
                        <div class="m-row-btns">
                            <button type="button" class="m-btn m-btn-ok m-btn-sm" data-rprep="ok" data-id="${c.id}">✓ Confirmar</button>
                            <button type="button" class="m-btn m-btn-err m-btn-sm" data-rprep="no" data-id="${c.id}">✕ Falta Pieza</button>
                        </div>
                    </article>`;
                }).join('')}
        </div>
    `;

    root.querySelectorAll('[data-rprep]').forEach(btn => {
        btn.addEventListener('click', async () => {
            const id = btn.dataset.id;
            try {
                if (btn.dataset.rprep === 'ok') {
                    await updateDoc(doc(db, 'citas', id), { refaccionesStatus: 'Confirmada', refaccionesFaltante: '' });
                    mostrarToast('✓ Refacciones confirmadas', 'ok');
                } else {
                    const falta = await pedirTextoHoja({ titulo: 'Rechazar Pre-picking', subtitulo: 'Se notificará a Citas', placeholder: 'Ej. Filtro de aceite agotado', textoOk: 'Rechazar' });
                    if (!falta) return;
                    await updateDoc(doc(db, 'citas', id), { refaccionesStatus: 'Rechazada', refaccionesFaltante: falta });
                    mostrarToast('Alerta enviada a Citas', 'err');
                }
            } catch { mostrarToast('Error al actualizar', 'err'); }
        });
    });
}

function renderPresupuestos(root, ctx) {
    const { state, filtrarPorMarca } = ctx;
    const lista = filtrarPorMarca(state.presupuestos).sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));

    root.innerHTML = `
        <button type="button" id="btnNuevoPresMob" class="m-btn m-btn-dark m-btn-full">+ Nuevo Presupuesto</button>
        <div class="m-stack">
            ${lista.length === 0 ? '<div class="m-card m-muted" style="text-align:center;">Sin solicitudes de presupuesto.</div>'
                : lista.map(p => {
                    const cls = p.estatus === 'Autorizado' || p.estatus === 'Pieza Llegó' ? 'b-ok' : (p.estatus === 'Rechazado' ? 'b-err' : 'b-warn');
                    return `<article class="m-unit-card ${cls}">
                        <div class="m-unit-top">
                            <strong>${escapeHTML(p.numeroOrden || 'Sin OS')} · ${escapeHTML(p.cliente || '')}</strong>
                            ${badgeMarcaHTML(p.marca)}
                        </div>
                        <div class="m-unit-meta">
                            <span>${escapeHTML(p.modelo || '')} · ${escapeHTML(p.placas || 'S/P')}</span>
                            <span class="m-status-pill">${escapeHTML(p.estatus || 'Solicitado')}</span>
                        </div>
                        <div class="m-unit-detail">🔧 ${escapeHTML(p.piezas || '')}</div>
                        <div style="font-size:0.86rem;">Monto: <strong>${p.monto > 0 ? mxnFormat.format(p.monto) : 'Por cotizar'}</strong></div>
                        <div class="m-row-btns">
                            <button type="button" class="m-btn m-btn-soft m-btn-sm" data-pact="cotizar" data-id="${p.id}">💲 Cotizar</button>
                            <button type="button" class="m-btn m-btn-ok m-btn-sm" data-pact="autorizar" data-id="${p.id}">✓ Autorizó</button>
                        </div>
                        <div class="m-row-btns">
                            <button type="button" class="m-btn m-btn-soft m-btn-sm" data-pact="pedido" data-id="${p.id}">🚚 Pedido</button>
                            <button type="button" class="m-btn m-btn-dark m-btn-sm" data-pact="llego" data-id="${p.id}">📦 Llegó</button>
                            <button type="button" class="m-btn m-btn-err m-btn-sm" data-pact="rechazar" data-id="${p.id}">✕ VP</button>
                        </div>
                    </article>`;
                }).join('')}
        </div>
    `;

    root.querySelector('#btnNuevoPresMob').addEventListener('click', () => {
        abrirHoja({
            titulo: 'Nuevo Presupuesto',
            bodyHTML: `
                <form id="npForm" class="m-stack">
                    <div class="m-field"><label for="npCli">Cliente *</label><input id="npCli" class="m-input" required></div>
                    <div class="m-field"><label for="npMod">Modelo *</label><input id="npMod" class="m-input" required></div>
                    <div class="m-field"><label for="npPzs">Piezas / Trabajos *</label><textarea id="npPzs" class="m-textarea" required></textarea></div>
                    <button type="submit" class="m-btn m-btn-dark m-btn-lg m-btn-full">Crear Solicitud</button>
                </form>`,
            onMount: (body) => {
                body.querySelector('#npForm').addEventListener('submit', async (e) => {
                    e.preventDefault();
                    try {
                        await addDoc(collection(db, 'presupuestos'), {
                            idCita: '', numeroOrden: '', marca: state.marca === 'GWM' ? 'GWM' : 'GAC',
                            cliente: body.querySelector('#npCli').value.trim(), telefono: '',
                            modelo: body.querySelector('#npMod').value.trim(), placas: 'S/P',
                            piezas: body.querySelector('#npPzs').value.trim(), monto: 0,
                            estatus: 'Solicitado', fecha: hoyISO(), timestamp: new Date().toISOString()
                        });
                        cerrarHoja();
                        mostrarToast('✓ Solicitud creada', 'ok');
                    } catch { mostrarToast('Error al crear solicitud', 'err'); }
                });
            }
        });
    });

    root.querySelectorAll('[data-pact]').forEach(btn => {
        btn.addEventListener('click', async () => {
            const p = state.presupuestos.find(x => x.id === btn.dataset.id);
            if (!p) return;
            const acc = btn.dataset.pact;
            const citaRel = p.idCita ? state.citas.find(c => c.id === p.idCita) : null;
            try {
                if (acc === 'cotizar') {
                    const m = await pedirTextoHoja({ titulo: 'Monto Cotizado ($ MXN)', valorInicial: p.monto || '', tipo: 'number', textoOk: 'Guardar' });
                    if (m === null) return;
                    await updateDoc(doc(db, 'presupuestos', p.id), { monto: Number(m) || 0, estatus: 'Cotizado' });
                    if (p.idCita) await updateDoc(doc(db, 'citas', p.idCita), construirPatchCambioEstatus(citaRel, 'Esperando Autorización'));
                    mostrarToast('✓ Cotizado', 'ok');
                } else if (acc === 'autorizar') {
                    await updateDoc(doc(db, 'presupuestos', p.id), { estatus: 'Autorizado' });
                    mostrarToast('✓ Autorizado', 'ok');
                } else if (acc === 'pedido') {
                    await updateDoc(doc(db, 'presupuestos', p.id), { estatus: 'Pedido a Planta' });
                    if (p.idCita) await updateDoc(doc(db, 'citas', p.idCita), { ...construirPatchCambioEstatus(citaRel, 'Esperando Refacción'), notasRefacciones: p.piezas });
                    mostrarToast('🚚 En Esperando Refacción', 'ok');
                } else if (acc === 'llego') {
                    await updateDoc(doc(db, 'presupuestos', p.id), { estatus: 'Pieza Llegó' });
                    if (p.idCita) await updateDoc(doc(db, 'citas', p.idCita), { ...construirPatchCambioEstatus(citaRel, 'Pieza Llegó'), notasRefacciones: p.piezas });
                    mostrarToast('📦 Pieza Llegó — Visible en Citas', 'ok');
                } else if (acc === 'rechazar') {
                    const motivo = await elegirOpcionHoja({ titulo: 'Motivo de Venta Perdida', opciones: MOTIVOS_VENTA_PERDIDA });
                    if (!motivo) return;
                    await updateDoc(doc(db, 'presupuestos', p.id), { estatus: 'Rechazado', motivoRechazo: motivo });
                    await addDoc(collection(db, 'ventas_perdidas'), {
                        idPresupuesto: p.id, idCita: p.idCita || '', numeroOrden: p.numeroOrden || '',
                        marca: p.marca || 'GAC', cliente: p.cliente || '', telefono: p.telefono || '',
                        modelo: p.modelo || '', placas: p.placas || 'S/P', piezas: p.piezas || '',
                        monto: Number(p.monto) || 0, motivo, seguimiento: 'Sin contacto',
                        asesor: state.usuario || 'Refacciones', fecha: hoyISO(), timestamp: new Date().toISOString()
                    });
                    mostrarToast('Registrado en Ventas Perdidas', 'err');
                }
            } catch { mostrarToast('Error al guardar cambio', 'err'); }
        });
    });
}

function renderPiezasEspera(root, ctx) {
    const { state, filtrarPorMarca } = ctx;
    const lista = filtrarPorMarca(state.citas)
        .filter(c => ['Esperando Refacción', 'Pieza Llegó', 'Esperando Autorización'].includes(c.status))
        .sort((a, b) => (a.fecha || '').localeCompare(b.fecha || ''));

    root.innerHTML = `
        <div class="m-muted">${lista.length} unidad(es) en espera de refacción / autorización</div>
        <div class="m-stack">
            ${lista.length === 0 ? '<div class="m-card m-muted" style="text-align:center;">Sin unidades detenidas por refacciones.</div>'
                : lista.map(c => `<article class="m-unit-card ${c.status === 'Pieza Llegó' ? 'b-ok' : 'b-warn'}">
                    <div class="m-unit-top"><strong>${escapeHTML(c.numeroOrden || 'Sin OS')} · ${escapeHTML(c.modelo)}</strong>${badgeEstatusHTML(c.status)}</div>
                    <div class="m-unit-meta"><span>${badgeMarcaHTML(c.marca)} ${escapeHTML(c.nombreCliente)}</span><span>${fmtFechaCorta(c.fecha)}</span></div>
                    <div class="m-unit-detail">${escapeHTML(c.notasRefacciones || c.detalle || '')}</div>
                    ${c.status === 'Esperando Refacción' ? `<button type="button" class="m-btn m-btn-ok m-btn-sm m-btn-full" data-mark-pl="${c.id}">📦 Marcar "Pieza Llegó"</button>` : ''}
                </article>`).join('')}
        </div>
    `;

    root.querySelectorAll('[data-mark-pl]').forEach(btn => {
        btn.addEventListener('click', async () => {
            try {
                await updateDoc(doc(db, 'citas', btn.dataset.markPl), { status: 'Pieza Llegó', ultimaActualizacion: new Date().toISOString() });
                mostrarToast('📦 Marcado como Pieza Llegó', 'ok');
            } catch { mostrarToast('Error al actualizar', 'err'); }
        });
    });
}

function renderVpRef(root, ctx) {
    const { state, filtrarPorMarca } = ctx;
    const lista = filtrarPorMarca(state.ventasPerdidas).sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''));
    const total = lista.reduce((s, v) => s + (Number(v.monto) || 0), 0);

    root.innerHTML = `
        <div class="m-muted">${lista.length} venta(s) perdida(s) · ${mxnFormat.format(total)}</div>
        <div class="m-stack">
            ${lista.length === 0 ? '<div class="m-card m-muted" style="text-align:center;">Sin registros de ventas perdidas.</div>'
                : lista.map(v => {
                    const tel = sanitizarTelefono(v.telefono);
                    return `<article class="m-unit-card b-err">
                        <div class="m-unit-top"><strong>${escapeHTML(v.cliente || '')}</strong><strong>${mxnFormat.format(Number(v.monto) || 0)}</strong></div>
                        <div class="m-unit-meta"><span>${badgeMarcaHTML(v.marca)} ${escapeHTML(v.modelo || '')}</span><span>${escapeHTML(v.seguimiento || 'Sin contacto')}</span></div>
                        <div class="m-muted">${escapeHTML(v.piezas || '')} — ${escapeHTML(v.motivo || '')}</div>
                        ${tel ? `<a class="m-btn m-btn-wa m-btn-sm m-btn-full" target="_blank" rel="noopener" href="${construirUrlWhatsApp(tel)}">💬 Contactar WhatsApp</a>` : ''}
                    </article>`;
                }).join('')}
        </div>
    `;
}
