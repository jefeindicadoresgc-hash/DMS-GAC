// js/views/asesor.js — Perfil ASESOR Móvil (Recepción, Órdenes con filtro Mis Unidades/Todo, Sin Cita y Ventas Perdidas)
import { db, collection, doc, updateDoc, addDoc, getDoc } from '../firebase.js';
import { abrirHojaEditarCita } from '../editar-cita.js';
import { catalogoServicios } from '../catalogo.js';
import {
    ESTATUS_ABIERTOS_TALLER, MOTIVOS_NOSHOW, hoyISO, proximoDiaLaboralISO,
    diffDiasCalendario, fmtFechaCorta, fmtMinutosCorto, escapeHTML, mxnFormat,
    badgeMarcaHTML, badgeEstatusHTML, badgeConfirmacionHTML, renderStepperHTML, previsualizarFolioOrdenSiguiente,
    confirmarConsecutivoFolio, generarFolioOrdenSiguiente, construirPatchCambioEstatus,
    sanitizarTelefono, construirUrlWhatsApp, copiarTexto, iniciarDictadoVoz,
    abrirHoja, cerrarHoja, confirmarAccion, elegirOpcionHoja, pedirTextoHoja, mostrarToast
} from '../core.js';

let fechaRec = hoyISO();
let busquedaRec = '';
let filtroOrd = 'ABIERTAS';
let busquedaOrd = '';
let filtroVP = 'ALL';

export function renderAsesorView(root, ctx) {
    const { state } = ctx;
    if (state.tab === 'recepcion') renderRecepcion(root, ctx);
    else if (state.tab === 'ordenes') renderOrdenes(root, ctx);
    else if (state.tab === 'sincita') renderSinCita(root, ctx);
    else if (state.tab === 'vp') renderVentasPerdidas(root, ctx);
}

function renderRecepcion(root, ctx) {
    const { state, filtrarPorMarca } = ctx;
    const esLider = state.rol === 'LIDER';
    const hoy = hoyISO();
    const prox = proximoDiaLaboralISO();
    const q = busquedaRec.trim().toLowerCase();

    let lista = filtrarPorMarca(state.citas).filter(c => c.status !== 'Cancelada');
    if (q) {
        lista = lista.filter(c => `${c.nombreCliente || ''} ${c.vin || ''} ${c.placas || ''} ${c.numeroOrden || ''} ${c.modelo || ''}`.toLowerCase().includes(q))
            .sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''))
            .slice(0, 40);
    } else {
        lista = lista.filter(c => c.fecha === fechaRec).sort((a, b) => (a.hora || '').localeCompare(b.hora || ''));
    }

    root.innerHTML = `
        <div class="m-pill-row">
            <button type="button" class="m-chip ${!q && fechaRec === hoy ? 'activa' : ''}" id="asHoy">Hoy</button>
            <button type="button" class="m-chip ${!q && fechaRec === prox ? 'activa' : ''}" id="asProx">Próximo</button>
            <input type="date" id="asFecha" class="m-input" style="min-height:38px; width:auto; flex:1;" value="${fechaRec}">
        </div>
        <input type="search" id="asBusq" class="m-input" value="${escapeHTML(busquedaRec)}" placeholder="Buscar placa, VIN, orden o cliente...">
        <div class="m-muted">${lista.length} registro(s) ${q ? '(búsqueda global)' : `el ${fmtFechaCorta(fechaRec)}`}</div>

        <div class="m-stack">
            ${lista.length === 0
                ? '<div class="m-card m-muted" style="text-align:center;">Sin citas para mostrar.</div>'
                : lista.map(c => {
                    const clsB = c.status === 'No Show' ? 'b-err' : (c.status === 'Agendada' ? (c.confirmacionStatus === 'Confirmada' ? 'b-ok' : 'b-info') : (c.status === 'Terminado' || c.status === 'Entregado' ? 'b-ok' : 'b-warn'));
                    const refTag = c.refaccionesStatus === 'Confirmada'
                        ? '<span class="m-badge st-terminado">✓ Ref. OK</span>'
                        : (c.refaccionesStatus === 'Rechazada' ? `<span class="m-badge st-noshow">✕ Falta pieza</span>` : '');
                    const btnEdit = esLider ? `<button type="button" class="m-btn m-btn-soft m-btn-sm" data-a-act="editar" data-id="${c.id}">✏️ Editar</button>` : '';
                    const acciones = c.status === 'Agendada'
                        ? `<div class="m-row-btns">
                            <button type="button" class="m-btn m-btn-dark m-btn-sm" data-a-act="recepcionar" data-id="${c.id}">🚗 Recepcionar</button>
                            ${btnEdit}
                            <button type="button" class="m-btn m-btn-soft m-btn-sm" style="color:var(--err);" data-a-act="noshow" data-id="${c.id}">No Show</button>
                           </div>`
                        : (c.status === 'No Show'
                            ? `<div class="m-row-btns">
                                <button type="button" class="m-btn m-btn-soft m-btn-sm" style="color:var(--ok); border-color:var(--ok);" data-a-act="revertir" data-id="${c.id}">↩ Revertir No Show</button>
                                ${btnEdit}
                               </div>`
                            : `<div class="m-row-btns">
                                <button type="button" class="m-btn m-btn-soft m-btn-sm" data-a-act="gestionar" data-id="${c.id}">⚙ Gestionar Orden</button>
                                ${btnEdit}
                               </div>`);
                    return `<article class="m-unit-card ${clsB}">
                        <div class="m-unit-top">
                            <strong>${escapeHTML(c.hora || 'S/H')} · ${escapeHTML(c.nombreCliente || '')}</strong>
                            <div style="display:flex; gap:4px; flex-wrap:wrap;">${badgeMarcaHTML(c.marca)} ${badgeEstatusHTML(c.status)}</div>
                        </div>
                        <div class="m-unit-meta">
                            <span><strong>${escapeHTML(c.modelo || '')}</strong> · ${escapeHTML(c.placas || 'S/P')}</span>
                            <span>${c.numeroOrden ? `<strong>${escapeHTML(c.numeroOrden)}</strong>` : `…${escapeHTML((c.vin || '').slice(-6))}`}</span>
                        </div>
                        <div class="m-unit-detail">${(c.etiquetas || []).join('')} ${escapeHTML(c.detalle || 'Sin detalle')}</div>
                        <div style="display:flex; gap:6px; flex-wrap:wrap;">
                            ${c.status === 'Agendada' ? badgeConfirmacionHTML(c) : ''}
                            ${refTag}
                        </div>
                        ${acciones}
                    </article>`;
                }).join('')}
        </div>
    `;

    root.querySelector('#asHoy').addEventListener('click', () => { busquedaRec = ''; fechaRec = hoy; renderRecepcion(root, ctx); });
    root.querySelector('#asProx').addEventListener('click', () => { busquedaRec = ''; fechaRec = prox; renderRecepcion(root, ctx); });
    root.querySelector('#asFecha').addEventListener('change', (e) => { if (e.target.value) { busquedaRec = ''; fechaRec = e.target.value; renderRecepcion(root, ctx); } });
    root.querySelector('#asBusq').addEventListener('input', (e) => { busquedaRec = e.target.value; renderRecepcion(root, ctx); });

    root.querySelectorAll('[data-a-act]').forEach(btn => {
        btn.addEventListener('click', () => {
            const cita = state.citas.find(c => c.id === btn.dataset.id);
            if (!cita) return;
            if (btn.dataset.aAct === 'editar') abrirHojaEditarCita(cita, state);
            else if (btn.dataset.aAct === 'recepcionar') abrirHojaRecepcion(cita, ctx);
            else if (btn.dataset.aAct === 'noshow') marcarNoShow(cita);
            else if (btn.dataset.aAct === 'revertir') revertirNoShow(cita);
            else if (btn.dataset.aAct === 'gestionar') abrirHojaGestionAsesor(cita, ctx);
        });
    });
}

function renderOrdenes(root, ctx) {
    const { state, filtrarPorMarca } = ctx;
    const hoy = hoyISO();
    const mesPref = hoy.slice(0, 7);
    const asesoresAct = (state.personal?.asesores || []).filter(a => a.activo !== false);
    const mostrarToggleMias = state.esClavePersonal && asesoresAct.length > 1;

    let lista = filtrarPorMarca(state.citas);
    if (filtroOrd === 'ABIERTAS') lista = lista.filter(c => ESTATUS_ABIERTOS_TALLER.includes(c.status));
    else if (filtroOrd === 'SLEEPING') lista = lista.filter(c => ESTATUS_ABIERTOS_TALLER.includes(c.status) && c.fecha && c.fecha < hoy);
    else if (filtroOrd === 'ESPERA') lista = lista.filter(c => ['Esperando Refacción', 'Pieza Llegó', 'Esperando Autorización'].includes(c.status));
    else if (filtroOrd === 'ENTREGADAS') lista = lista.filter(c => c.status === 'Entregado' && String(c.fechaEntrega || c.fecha || '').startsWith(mesPref));

    if (mostrarToggleMias && state.soloMiasAsesor && state.usuario) {
        lista = lista.filter(c => !c.asesorNombre || c.asesorNombre === state.usuario);
    }

    const q = busquedaOrd.trim().toLowerCase();
    if (q) lista = lista.filter(c => `${c.numeroOrden || ''} ${c.nombreCliente || ''} ${c.placas || ''} ${c.modelo || ''} ${c.tecnicoNombre || ''}`.toLowerCase().includes(q));
    lista.sort((a, b) => (a.fecha || '').localeCompare(b.fecha || ''));

    root.innerHTML = `
        ${mostrarToggleMias ? `<div class="m-pill-row">
            <button type="button" class="m-chip ${!state.soloMiasAsesor ? 'activa' : ''}" id="asTodoBtn">Todo el Taller</button>
            <button type="button" class="m-chip ${state.soloMiasAsesor ? 'activa' : ''}" id="asMiasBtn">Mis Órdenes (${escapeHTML(state.usuario)})</button>
        </div>` : ''}
        <div class="m-pill-row">
            ${[['ABIERTAS', 'Abiertas'], ['SLEEPING', '🔴 Sleeping'], ['ESPERA', '📦 Refacción'], ['ENTREGADAS', '✅ Entregadas']].map(([k, l]) =>
                `<button type="button" class="m-chip ${filtroOrd === k ? 'activa' : ''}" data-ofil="${k}">${l}</button>`
            ).join('')}
        </div>
        <input type="search" id="asOrdBusq" class="m-input" value="${escapeHTML(busquedaOrd)}" placeholder="Buscar orden, cliente, placas...">
        <div class="m-stack">
            ${lista.length === 0
                ? '<div class="m-card m-muted" style="text-align:center;">Sin órdenes en este filtro.</div>'
                : lista.map(c => {
                    const dias = Math.max(0, diffDiasCalendario(c.fecha, c.status === 'Entregado' ? (c.fechaEntrega || c.fecha) : hoy));
                    const clsB = dias >= 2 && c.status !== 'Entregado' ? 'b-err' : (c.status === 'En Trabajo' ? 'b-warn' : (c.status === 'Terminado' || c.status === 'Entregado' ? 'b-ok' : 'b-info'));
                    return `<article class="m-unit-card ${clsB}" data-open-ord="${c.id}" style="cursor:pointer;">
                        <div class="m-unit-top">
                            <div>${badgeMarcaHTML(c.marca)} <strong>${escapeHTML(c.numeroOrden || 'Sin OS')}</strong> · ${escapeHTML(c.modelo || '')}</div>
                            ${badgeEstatusHTML(c.status)}
                        </div>
                        <div class="m-unit-meta">
                            <span><strong>${escapeHTML(c.nombreCliente || '')}</strong> · ${escapeHTML(c.placas || 'S/P')}</span>
                            <span class="m-status-pill" style="color:${dias >= 2 ? 'var(--err)' : 'var(--muted)'};">${fmtFechaCorta(c.fecha)} · ${dias === 0 ? 'Hoy' : `${dias}d`}</span>
                        </div>
                        <div class="m-unit-meta">
                            <span>👨‍🔧 ${escapeHTML(c.tecnicoNombre || 'Libre')}</span>
                            <span>⏱ ${fmtMinutosCorto(c.tiempoAcumulado || 0)}</span>
                        </div>
                    </article>`;
                }).join('')}
        </div>
    `;

    root.querySelector('#asTodoBtn')?.addEventListener('click', () => { state.soloMiasAsesor = false; renderOrdenes(root, ctx); });
    root.querySelector('#asMiasBtn')?.addEventListener('click', () => { state.soloMiasAsesor = true; renderOrdenes(root, ctx); });
    root.querySelectorAll('[data-ofil]').forEach(b => b.addEventListener('click', () => { filtroOrd = b.dataset.ofil; renderOrdenes(root, ctx); }));
    root.querySelector('#asOrdBusq').addEventListener('input', (e) => { busquedaOrd = e.target.value; renderOrdenes(root, ctx); });
    root.querySelectorAll('[data-open-ord]').forEach(el => {
        el.addEventListener('click', () => {
            const cita = state.citas.find(c => c.id === el.dataset.openOrd);
            if (cita) abrirHojaGestionAsesor(cita, ctx);
        });
    });
}

async function abrirHojaRecepcion(cita, ctx) {
    const { state } = ctx;
    const folioSug = cita.numeroOrden || await previsualizarFolioOrdenSiguiente(cita.marca);
    const asesores = (state.personal?.asesores || []).filter(a => a.activo !== false);
    const tecnicos = (state.personal?.tecnicos || []).filter(t => t.activo !== false);
    const asesorDefault = (asesores.length === 1) ? asesores[0].nombre : (state.usuario || asesores[0]?.nombre || 'Asesor Postventa');
    const tecDefault = cita.tecnicoNombre || (tecnicos.length === 1 ? tecnicos[0].nombre : '');

    abrirHoja({
        titulo: 'Recepcionar y Abrir Orden',
        subtitulo: `${cita.marca} ${cita.modelo} · ${cita.nombreCliente}`,
        bodyHTML: `
            <form id="mRecForm" class="m-stack">
                <div class="m-field">
                    <label for="mrOrden">No. de Orden *</label>
                    <input type="text" id="mrOrden" class="m-input" autocapitalize="characters" value="${escapeHTML(folioSug)}" required style="text-transform:uppercase;">
                </div>
                <div class="m-field">
                    <label for="mrPlacas">Placas *</label>
                    <input type="text" id="mrPlacas" class="m-input" autocapitalize="characters" value="${escapeHTML(cita.placas || '')}" required placeholder="Ej. YXX-123-A" style="text-transform:uppercase;">
                </div>
                <div class="m-field">
                    <label for="mrKm">Kilometraje Actual *</label>
                    <input type="number" inputmode="numeric" id="mrKm" class="m-input" value="${escapeHTML(cita.kmActual || cita.kmServicio || '')}" required min="0">
                </div>
                <div class="m-field">
                    <label for="mrAsesor">Asesor Responsable *</label>
                    <select id="mrAsesor" class="m-select" required>
                        ${!asesores.some(a => a.nombre === asesorDefault) && asesorDefault ? `<option value="${escapeHTML(asesorDefault)}" selected>${escapeHTML(asesorDefault)}</option>` : ''}
                        ${asesores.map(a => `<option value="${escapeHTML(a.nombre)}" ${a.nombre === asesorDefault ? 'selected' : ''}>${escapeHTML(a.nombre)}</option>`).join('')}
                    </select>
                </div>
                <div class="m-field">
                    <label for="mrTecnico">Técnico Asignado</label>
                    <select id="mrTecnico" class="m-select">
                        ${tecnicos.length !== 1 ? '<option value="">Libre (Cualquier bahía)</option>' : ''}
                        ${tecnicos.map(t => `<option value="${escapeHTML(t.nombre)}" ${t.nombre === tecDefault ? 'selected' : ''}>${escapeHTML(t.nombre)} (${escapeHTML(t.bahia || 'Taller')})</option>`).join('')}
                    </select>
                </div>
                <div class="m-field">
                    <label for="mrPrueba">¿Prueba de Camino?</label>
                    <select id="mrPrueba" class="m-select"><option value="No">No</option><option value="Sí">Sí — Requiere prueba</option></select>
                </div>
                <div class="m-field">
                    <label for="mrObs">Instrucciones para Taller</label>
                    <textarea id="mrObs" class="m-textarea" placeholder="Notas o detalles que el técnico debe revisar...">${escapeHTML(cita.observacionesRecepcion || '')}</textarea>
                </div>
                <button type="submit" class="m-btn m-btn-dark m-btn-lg m-btn-full">✓ Abrir Orden y Enviar a Taller</button>
            </form>
        `,
        onMount: (body) => {
            body.querySelector('#mRecForm').addEventListener('submit', async (e) => {
                e.preventDefault();
                const btn = body.querySelector('button[type="submit"]');
                btn.disabled = true;
                btn.textContent = 'Guardando...';
                const numeroOrden = body.querySelector('#mrOrden').value.toUpperCase().trim();
                const placas = body.querySelector('#mrPlacas').value.toUpperCase().trim();
                const kmActual = Number(body.querySelector('#mrKm').value) || 0;
                const asesorNombre = body.querySelector('#mrAsesor').value;
                const tecnicoNombre = body.querySelector('#mrTecnico').value;
                const pruebaCamino = body.querySelector('#mrPrueba').value;
                const obs = body.querySelector('#mrObs').value.trim();

                try {
                    await updateDoc(doc(db, 'citas', cita.id), {
                        numeroOrden, placas, kmActual, asesorNombre, tecnicoNombre,
                        observacionesRecepcion: obs,
                        datosExtra: { pruebaCamino, obsRecepcion: obs },
                        status: 'Recepcionado',
                        horaRecepcion: new Date().toISOString()
                    });
                    await confirmarConsecutivoFolio(cita.marca, numeroOrden);
                    cerrarHoja();
                    mostrarToast(`✓ Orden ${numeroOrden} enviada a Taller`, 'ok');
                } catch {
                    mostrarToast('Error al abrir orden', 'err');
                    btn.disabled = false;
                    btn.textContent = '✓ Abrir Orden y Enviar a Taller';
                }
            });
        }
    });
}

async function marcarNoShow(cita) {
    const motivo = await elegirOpcionHoja({
        titulo: `No Show · ${cita.nombreCliente}`,
        subtitulo: 'Selecciona el motivo',
        opciones: MOTIVOS_NOSHOW
    });
    if (!motivo) return;
    try {
        await updateDoc(doc(db, 'citas', cita.id), {
            status: 'No Show', motivoNoShow: motivo, tuvoNoShow: true, timestampNoShow: new Date().toISOString()
        });
        mostrarToast('Marcado como No Show', 'err');
    } catch { mostrarToast('Error al actualizar', 'err'); }
}

async function revertirNoShow(cita) {
    const ok = await confirmarAccion({
        titulo: '¿Revertir No Show?',
        mensaje: `Se restaurará ${cita.nombreCliente} a "Agendada" para recepcionar.`,
        textoOk: 'Sí, restaurar'
    });
    if (!ok) return;
    try {
        await updateDoc(doc(db, 'citas', cita.id), { status: 'Agendada', tuvoNoShow: false, motivoNoShow: '' });
        mostrarToast('✓ Cita restaurada a Agendada', 'ok');
    } catch { mostrarToast('Error al restaurar', 'err'); }
}

async function abrirHojaGestionAsesor(cita, ctx) {
    const { state } = ctx;
    const tel = sanitizarTelefono(cita.telefono);
    const dias = Math.max(0, diffDiasCalendario(cita.fecha, cita.status === 'Entregado' ? (cita.fechaEntrega || cita.fecha) : hoyISO()));
    const bit = Array.isArray(cita.bitacora) ? cita.bitacora : [];

    let insp = null;
    try {
        const snap = await getDoc(doc(db, 'inspecciones_tecnicas', cita.id));
        if (snap.exists()) insp = snap.data();
    } catch {}

    abrirHoja({
        titulo: `${cita.numeroOrden || 'Sin OS'} · ${cita.marca} ${cita.modelo}`,
        subtitulo: `${cita.nombreCliente} · ${cita.placas || 'S/P'}`,
        bodyHTML: `
            ${renderStepperHTML(cita.status)}
            <div class="m-row-btns" style="margin-bottom:10px;">
                ${tel ? `<a class="m-btn m-btn-soft m-btn-sm" href="tel:${encodeURIComponent(tel)}">📞 Llamar</a>
                <a class="m-btn m-btn-wa m-btn-sm" target="_blank" rel="noopener" href="${construirUrlWhatsApp(tel)}">💬 WhatsApp</a>` : ''}
                ${cita.vin ? `<button type="button" class="m-btn m-btn-soft m-btn-sm" id="agCopyVin">📋 VIN</button>` : ''}
                ${state.rol === 'LIDER' ? `<button type="button" class="m-btn m-btn-dark m-btn-sm" id="agEditarCita">✏️ Editar</button>` : ''}
            </div>

            <div class="m-meta-grid">
                <div class="m-meta-box"><span>Permanencia</span><strong>${dias}d · Ing. ${fmtFechaCorta(cita.fecha)}</strong></div>
                <div class="m-meta-box"><span>Técnico / Tiempo</span><strong>${escapeHTML(cita.tecnicoNombre || 'Libre')} · ${fmtMinutosCorto(cita.tiempoAcumulado || 0)}</strong></div>
            </div>

            <div class="m-unit-detail" style="margin-bottom:10px;">
                <div>${(cita.etiquetas || []).join('')} ${escapeHTML(cita.detalle || '')}</div>
                ${insp ? `<div style="margin-top:6px; padding-top:6px; border-top:1px dashed var(--border); font-size:0.78rem;">
                    <strong style="color:var(--ok);">✓ Inspección técnica concluida</strong><br>
                    ${insp.causaFallo ? `<b>Diag:</b> ${escapeHTML(insp.causaFallo)} → ${escapeHTML(insp.remedioFallo || '')}<br>` : ''}
                    <b>Notas:</b> ${escapeHTML(insp.comentarios || 'Sin observaciones')}
                </div>` : '<div class="m-muted" style="margin-top:4px;">Inspección técnica pendiente.</div>'}
            </div>

            <div class="m-stack">
                ${cita.status !== 'Entregado' ? `<div class="m-field">
                    <label for="agSelSt">Cambiar Estatus</label>
                    <select id="agSelSt" class="m-select">
                        ${ESTATUS_ABIERTOS_TALLER.map(st => `<option value="${st}" ${cita.status === st ? 'selected' : ''}>${st}</option>`).join('')}
                    </select>
                </div>` : ''}

                <div class="m-row-btns">
                    <button type="button" id="agBtnAdic" class="m-btn m-btn-soft m-btn-sm">+ Adicional</button>
                    <button type="button" id="agBtnPres" class="m-btn m-btn-soft m-btn-sm">💸 Pedir Presup.</button>
                </div>

                <div class="m-card" style="background:var(--bg); padding:10px;">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
                        <strong style="font-size:0.78rem;">Bitácora (${bit.length})</strong>
                        <button type="button" id="agVoz" class="m-btn m-btn-soft m-btn-sm">🎤 Dictar</button>
                    </div>
                    ${bit.length ? `<div class="m-stack" style="gap:5px; margin-bottom:8px;">${bit.slice(-4).map(b => `<div style="background:#fff; border:1px solid var(--border); border-radius:9px; padding:7px; font-size:0.78rem;"><strong>${escapeHTML(b.autor)}</strong> <span class="m-muted">${escapeHTML(b.fechaHora)}</span><div>${escapeHTML(b.texto)}</div></div>`).join('')}</div>` : ''}
                    <textarea id="agNota" class="m-textarea" style="min-height:58px; background:#fff;" placeholder="Nota de seguimiento..."></textarea>
                    <button type="button" id="agSaveNota" class="m-btn m-btn-dark m-btn-sm m-btn-full" style="margin-top:6px;">Guardar Nota</button>
                </div>

                ${cita.status !== 'Entregado' ? `<div class="m-card" style="background:var(--ok-bg); border-color:#b9dec6;">
                    <strong style="color:var(--ok); font-size:0.84rem; display:block; margin-bottom:8px;">Paso Final · Entregar Unidad</strong>
                    <div class="m-stack">
                        <div class="m-field">
                            <label for="agCalif">Calificación del Cliente</label>
                            <select id="agCalif" class="m-select" style="background:#fff;">
                                <option value="Excelente">⭐ Excelente</option>
                                <option value="Bueno">👍 Bueno</option>
                                <option value="Regular">⚠️ Regular</option>
                                <option value="Malo">❌ Malo</option>
                            </select>
                        </div>
                        <div class="m-field oculto" id="agMotWrap">
                            <label for="agMotTxt">Motivo (menor a Excelente) *</label>
                            <textarea id="agMotTxt" class="m-textarea" style="background:#fff; min-height:64px;"></textarea>
                        </div>
                        <div class="m-field">
                            <label for="agMonto">Total Facturado ($)</label>
                            <input type="number" inputmode="decimal" id="agMonto" class="m-input" style="background:#fff;" value="${escapeHTML(cita.precioServicio || '')}" placeholder="0">
                        </div>
                        <button type="button" id="agEntregar" class="m-btn m-btn-ok m-btn-lg m-btn-full">✓ Confirmar Entrega</button>
                    </div>
                </div>` : ''}
            </div>
        `,
        onMount: (body) => {
            body.querySelector('#agCopyVin')?.addEventListener('click', () => copiarTexto(cita.vin, 'VIN copiado'));
            body.querySelector('#agEditarCita')?.addEventListener('click', () => abrirHojaEditarCita(cita, state));
            body.querySelector('#agVoz')?.addEventListener('click', (e) => iniciarDictadoVoz(body.querySelector('#agNota'), e.currentTarget));

            body.querySelector('#agSelSt')?.addEventListener('change', async (e) => {
                const st = e.target.value;
                try {
                    await updateDoc(doc(db, 'citas', cita.id), construirPatchCambioEstatus(cita, st));
                    mostrarToast(`Estatus: ${st}`, 'ok');
                } catch { mostrarToast('Error al cambiar estatus', 'err'); }
            });

            body.querySelector('#agBtnAdic').addEventListener('click', async () => {
                const extra = await pedirTextoHoja({ titulo: 'Trabajo Adicional', placeholder: 'Ej. Balatas delanteras + alineación', textoOk: 'Agregar' });
                if (!extra) return;
                const nuevoDet = `${cita.detalle || ''} | + ADICIONAL: ${extra}`;
                await updateDoc(doc(db, 'citas', cita.id), { detalle: nuevoDet });
                mostrarToast('✓ Adicional agregado', 'ok');
            });

            body.querySelector('#agBtnPres').addEventListener('click', async () => {
                const piezas = await pedirTextoHoja({ titulo: 'Solicitar Presupuesto a Refacciones', subtitulo: `${cita.numeroOrden || ''} · ${cita.nombreCliente}`, placeholder: 'Describe piezas o trabajos a cotizar...', tipo: 'textarea', textoOk: 'Enviar a Refacciones' });
                if (!piezas) return;
                await addDoc(collection(db, 'presupuestos'), {
                    idCita: cita.id, numeroOrden: cita.numeroOrden || '', marca: cita.marca || 'GAC',
                    cliente: cita.nombreCliente || '', telefono: cita.telefono || '', modelo: cita.modelo || '',
                    placas: cita.placas || 'S/P', piezas, monto: 0, estatus: 'Solicitado',
                    solicitadoPor: state.usuario || 'Asesor', fecha: hoyISO(), timestamp: new Date().toISOString()
                });
                mostrarToast('✓ Enviado a Refacciones', 'ok');
            });

            body.querySelector('#agSaveNota').addEventListener('click', async (e) => {
                const txt = body.querySelector('#agNota').value.trim();
                if (!txt) return;
                e.currentTarget.disabled = true;
                const nBit = [...bit, { autor: state.usuario || 'Asesor', fechaHora: new Date().toLocaleString('es-MX'), texto: txt }];
                try {
                    await updateDoc(doc(db, 'citas', cita.id), { bitacora: nBit });
                    mostrarToast('✓ Nota guardada', 'ok');
                    abrirHojaGestionAsesor({ ...cita, bitacora: nBit }, ctx);
                } catch { mostrarToast('Error al guardar nota', 'err'); e.currentTarget.disabled = false; }
            });

            const selCalif = body.querySelector('#agCalif');
            selCalif?.addEventListener('change', () => {
                body.querySelector('#agMotWrap').classList.toggle('oculto', selCalif.value === 'Excelente');
            });

            body.querySelector('#agEntregar')?.addEventListener('click', async (e) => {
                const calif = selCalif.value;
                const mot = body.querySelector('#agMotTxt').value.trim();
                if (calif !== 'Excelente' && !mot) { mostrarToast('Escribe el motivo de calificación', 'err'); return; }
                const btn = e.currentTarget;
                btn.disabled = true;
                const montoFinal = Number(body.querySelector('#agMonto').value) || 0;
                const nBit = mot ? [...bit, { autor: state.usuario || 'Asesor', fechaHora: new Date().toLocaleString('es-MX'), texto: `Entrega (${calif}): ${mot}` }] : bit;
                try {
                    await updateDoc(doc(db, 'citas', cita.id), {
                        ...construirPatchCambioEstatus(cita, 'Entregado'),
                        calificacionCliente: calif, motivoCalificacion: mot, montoFinal, bitacora: nBit,
                        fechaEntrega: hoyISO(), timestampEntrega: Date.now()
                    });
                    cerrarHoja();
                    mostrarToast('✓ Unidad entregada', 'ok');
                } catch { mostrarToast('Error al entregar', 'err'); btn.disabled = false; }
            });
        }
    });
}

function renderSinCita(root, ctx) {
    const { state } = ctx;
    const marcaIni = state.marca === 'GWM' ? 'GWM' : 'GAC';
    root.innerHTML = `
        <form id="mScForm" class="m-card m-stack">
            <h2 class="m-card-title">⚡ Alta Rápida Sin Cita / Garantía</h2>
            <div class="m-field"><label for="scM">Marca *</label><select id="scM" class="m-select"><option value="GAC" ${marcaIni === 'GAC' ? 'selected' : ''}>GAC Motor</option><option value="GWM" ${marcaIni === 'GWM' ? 'selected' : ''}>GWM</option></select></div>
            <div class="m-field"><label for="scMod">Modelo *</label><select id="scMod" class="m-select" required></select></div>
            <div class="m-field"><label for="scCli">Cliente *</label><input type="text" id="scCli" class="m-input" autocomplete="name" required></div>
            <div class="m-field"><label for="scVin">VIN *</label><input type="text" id="scVin" class="m-input" minlength="6" maxlength="17" autocapitalize="characters" required style="text-transform:uppercase;"></div>
            <div class="m-field"><label for="scPlc">Placas *</label><input type="text" id="scPlc" class="m-input" autocapitalize="characters" required style="text-transform:uppercase;"></div>
            <div class="m-field"><label for="scTel">WhatsApp (10 dígitos) *</label><input type="tel" inputmode="numeric" id="scTel" class="m-input" minlength="10" maxlength="10" required></div>
            <div class="m-field"><label for="scKm">Kilometraje *</label><input type="number" inputmode="numeric" id="scKm" class="m-input" required min="0"></div>
            <div class="m-field">
                <label>Tipo de Ingreso *</label>
                <div class="m-check-grid">
                    <label class="m-check-tile"><input type="checkbox" id="scMant"> 🟢 Mant.</label>
                    <label class="m-check-tile"><input type="checkbox" id="scRep"> 🟡 Rep.</label>
                    <label class="m-check-tile"><input type="checkbox" id="scDiag"> 🔴 Diag.</label>
                    <label class="m-check-tile"><input type="checkbox" id="scGar"> 🛡️ Garantía</label>
                </div>
            </div>
            <div class="m-field"><label for="scDet">Detalle / Falla *</label><textarea id="scDet" class="m-textarea" required></textarea></div>
            <button type="submit" class="m-btn m-btn-dark m-btn-lg m-btn-full">✓ Crear Orden y Enviar a Bahía</button>
        </form>
    `;

    const selM = root.querySelector('#scM');
    const selMod = root.querySelector('#scMod');
    const poblar = () => {
        const mods = catalogoServicios[selM.value]?.modelos || [];
        selMod.innerHTML = '<option value="">Seleccione modelo...</option>' + mods.map(m => `<option value="${escapeHTML(m)}">${escapeHTML(m)}</option>`).join('');
    };
    selM.addEventListener('change', poblar);
    poblar();

    root.querySelector('#scTel').addEventListener('input', (e) => { e.target.value = sanitizarTelefono(e.target.value); });

    root.querySelector('#mScForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const etq = [];
        if (root.querySelector('#scMant').checked) etq.push('🟢');
        if (root.querySelector('#scRep').checked) etq.push('🟡');
        if (root.querySelector('#scDiag').checked) etq.push('🔴');
        const esGar = root.querySelector('#scGar').checked;
        if (!etq.length && !esGar) { mostrarToast('Marca al menos un tipo de ingreso', 'err'); return; }

        const btn = root.querySelector('button[type="submit"]');
        btn.disabled = true;
        btn.textContent = 'Creando...';
        try {
            const marca = selM.value;
            const numeroOrden = await generarFolioOrdenSiguiente(marca);
            const asesoresAct = (state.personal?.asesores || []).filter(a => a.activo !== false);
            const tecnicosAct = (state.personal?.tecnicos || []).filter(t => t.activo !== false);
            const asesorFinal = asesoresAct.length === 1 ? asesoresAct[0].nombre : (state.usuario || 'Asesor Postventa');
            const tecnicoFinal = tecnicosAct.length === 1 ? tecnicosAct[0].nombre : '';
            const ahora = new Date();
            const hora = `${String(ahora.getHours()).padStart(2, '0')}:${String(ahora.getMinutes()).padStart(2, '0')}`;
            await addDoc(collection(db, 'citas'), {
                marca, modelo: selMod.value, nombreCliente: root.querySelector('#scCli').value.trim(),
                vin: root.querySelector('#scVin').value.toUpperCase().trim(),
                placas: root.querySelector('#scPlc').value.toUpperCase().trim(),
                telefono: sanitizarTelefono(root.querySelector('#scTel').value),
                kmActual: Number(root.querySelector('#scKm').value) || 0,
                etiquetas: etq, esGarantia: esGar, detalle: root.querySelector('#scDet').value.trim(),
                numeroOrden, asesorNombre: asesorFinal, tecnicoNombre: tecnicoFinal, fecha: hoyISO(), hora,
                origen: esGar ? 'GARANTIA' : 'SIN_CITA', status: 'Recepcionado', refaccionesStatus: 'Pendiente',
                horaRecepcion: ahora.toISOString(), timestamp: ahora.toISOString()
            });
            mostrarToast(`✓ Orden ${numeroOrden} creada`, 'ok');
            ctx.cambiarTab('ordenes');
        } catch {
            mostrarToast('Error al crear orden', 'err');
            btn.disabled = false;
            btn.textContent = '✓ Crear Orden y Enviar a Bahía';
        }
    });
}

function renderVentasPerdidas(root, ctx) {
    const { state, filtrarPorMarca } = ctx;
    let lista = filtrarPorMarca(state.ventasPerdidas);
    if (filtroVP !== 'ALL') lista = lista.filter(v => (v.seguimiento || 'Sin contacto') === filtroVP);
    lista.sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''));
    const total = lista.reduce((s, v) => s + (Number(v.monto) || 0), 0);

    root.innerHTML = `
        <div class="m-pill-row">
            ${[['ALL', 'Todas'], ['Sin contacto', 'Sin contacto'], ['En seguimiento', 'Seguimiento'], ['Recuperada', 'Recuperadas']].map(([k, l]) =>
                `<button type="button" class="m-chip ${filtroVP === k ? 'activa' : ''}" data-vpf="${k}">${l}</button>`
            ).join('')}
        </div>
        <div class="m-muted">${lista.length} registro(s) · Potencial ${mxnFormat.format(total)}</div>
        <div class="m-stack">
            ${lista.length === 0 ? '<div class="m-card m-muted" style="text-align:center;">Sin ventas perdidas.</div>'
                : lista.map(v => {
                    const tel = sanitizarTelefono(v.telefono);
                    return `<article class="m-unit-card b-err">
                        <div class="m-unit-top"><strong>${escapeHTML(v.cliente || '')}</strong><strong>${mxnFormat.format(Number(v.monto) || 0)}</strong></div>
                        <div class="m-unit-meta"><span>${badgeMarcaHTML(v.marca)} ${escapeHTML(v.modelo || '')}</span><span>${fmtFechaCorta(v.fecha)}</span></div>
                        <div class="m-unit-detail">${escapeHTML(v.piezas || '')}<div style="color:var(--err); margin-top:3px; font-size:0.78rem;">Motivo: ${escapeHTML(v.motivo || '—')}</div></div>
                        <select class="m-select vp-sel" data-id="${v.id}">
                            ${['Sin contacto', 'En seguimiento', 'Recuperada', 'Perdida'].map(s => `<option value="${s}" ${(v.seguimiento || 'Sin contacto') === s ? 'selected' : ''}>${s}</option>`).join('')}
                        </select>
                        ${tel ? `<div class="m-row-btns">
                            <a class="m-btn m-btn-soft m-btn-sm" href="tel:${encodeURIComponent(tel)}">📞 Llamar</a>
                            <a class="m-btn m-btn-wa m-btn-sm" target="_blank" rel="noopener" href="${construirUrlWhatsApp(tel)}">💬 WhatsApp</a>
                        </div>` : ''}
                    </article>`;
                }).join('')}
        </div>
    `;

    root.querySelectorAll('[data-vpf]').forEach(b => b.addEventListener('click', () => { filtroVP = b.dataset.vpf; renderVentasPerdidas(root, ctx); }));
    root.querySelectorAll('.vp-sel').forEach(sel => {
        sel.addEventListener('change', async () => {
            try {
                await updateDoc(doc(db, 'ventas_perdidas', sel.dataset.id), { seguimiento: sel.value });
                mostrarToast('Seguimiento actualizado', 'ok');
            } catch { mostrarToast('Error al guardar', 'err'); }
        });
    });
}
