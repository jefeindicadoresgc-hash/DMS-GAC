// js/views/lider.js — Perfil LÍDER (Torre de Control Móvil: Pulso en Vivo, Alertas, Reasignación, Personal y Operar Todo)
import { db, doc, updateDoc, deleteDoc } from '../firebase.js';
import { abrirHojaEditarCita } from '../editar-cita.js';
import {
    ESTATUS_ABIERTOS_TALLER, CLAVES_RESERVADAS, hoyISO, proximoDiaLaboralISO,
    diffDiasCalendario, fmtFechaCorta, fmtMinutosCorto, escapeHTML, mxnFormat,
    badgeMarcaHTML, badgeEstatusHTML, renderStepperHTML, construirPatchCambioEstatus,
    sanitizarTelefono, construirUrlWhatsApp, copiarTexto, iniciarDictadoVoz, esHoraConfirmacion3PM,
    guardarConfigPersonal, abrirHoja, cerrarHoja, confirmarAccion, mostrarToast
} from '../core.js';

let filtroOrd = 'ABIERTAS';
let busquedaOrd = '';

export function renderLiderView(root, ctx) {
    const { state } = ctx;
    if (state.tab === 'pulso') renderPulso(root, ctx);
    else if (state.tab === 'ordenes') renderOrdenes(root, ctx);
    else if (state.tab === 'equipo') renderEquipoYPersonal(root, ctx);
    else if (state.tab === 'operar') renderOperarModulos(root, ctx);
}

function renderPulso(root, ctx) {
    const { state, filtrarPorMarca } = ctx;
    const hoy = hoyISO();
    const prox = proximoDiaLaboralISO();
    const mesPref = hoy.slice(0, 7);
    const metaNS = Number(state.personal?.metaNoShowPct) || 5;

    const citas = filtrarPorMarca(state.citas);
    const citasHoy = citas.filter(c => c.fecha === hoy && c.status !== 'Cancelada' && c.origen !== 'SIN_CITA');
    const citasHoyRec = citasHoy.filter(c => ESTATUS_ABIERTOS_TALLER.includes(c.status) || c.status === 'Entregado');
    const abiertas = citas.filter(c => ESTATUS_ABIERTOS_TALLER.includes(c.status));
    const enTrabajo = abiertas.filter(c => c.status === 'En Trabajo');
    const pausadas = abiertas.filter(c => ['Detenido', 'Esperando Refacción', 'Esperando Autorización'].includes(c.status));
    const terminadas = abiertas.filter(c => c.status === 'Terminado');
    const sleeping = abiertas
        .filter(c => c.fecha && c.fecha < hoy)
        .map(c => ({ ...c, diasEst: diffDiasCalendario(c.fecha, hoy) }))
        .sort((a, b) => b.diasEst - a.diasEst);

    const mesProg = citas.filter(c => String(c.fecha || '').startsWith(mesPref) && c.fecha <= hoy && c.status !== 'Cancelada' && c.origen !== 'SIN_CITA');
    const mesNS = mesProg.filter(c => c.status === 'No Show' || c.tuvoNoShow);
    const pctNS = mesProg.length ? (mesNS.length / mesProg.length) * 100 : 0;

    const vpMes = filtrarPorMarca(state.ventasPerdidas).filter(v => String(v.fecha || '').startsWith(mesPref));
    const montoVP = vpMes.reduce((s, v) => s + (Number(v.monto) || 0), 0);

    const proxAgendadas = citas.filter(c => c.fecha === prox && c.status === 'Agendada');
    const proxPendConf = proxAgendadas.filter(c => c.confirmacionStatus !== 'Confirmada');
    const pendGAC = proxPendConf.filter(c => c.marca === 'GAC').length;
    const pendGWM = proxPendConf.filter(c => c.marca === 'GWM').length;

    const prepRech = citas.filter(c => (c.fecha === hoy || c.fecha === prox) && c.refaccionesStatus === 'Rechazada');
    const califBajas = citas.filter(c => String(c.fechaEntrega || c.fecha || '').startsWith(mesPref) && ['Regular', 'Malo'].includes(c.calificacionCliente));
    const nsPend = citas.filter(c => c.status === 'No Show');

    const alertas = [];
    if (proxPendConf.length > 0) {
        const es3pm = esHoraConfirmacion3PM();
        alertas.push({
            tipo: es3pm ? 'err' : 'warn',
            ico: '🕒',
            tit: `${proxPendConf.length} cita(s) de mañana sin confirmar (${fmtFechaCorta(prox)})`,
            sub: `${es3pm ? 'Confirmación 3:00 PM pendiente' : 'Por confirmar a las 3:00 PM'} · GAC: ${pendGAC} · GWM: ${pendGWM}`,
            act: 'go_confirmar'
        });
    }
    if (sleeping.length) {
        alertas.push({ tipo: 'err', ico: '🔴', tit: `${sleeping.length} unidad(es) Sleeping Over (≥ 1 día)`, sub: `Máximo ${sleeping[0].diasEst} día(s) en taller`, act: 'go_sleeping' });
    }
    if (pausadas.length) {
        alertas.push({ tipo: 'warn', ico: '⏸', tit: `${pausadas.length} orden(es) pausadas o en espera`, sub: 'Refacción, autorización o detenidas', act: 'go_espera' });
    }
    if (prepRech.length) {
        alertas.push({ tipo: 'err', ico: '📦', tit: `${prepRech.length} cita(s) con Pre-picking rechazado`, sub: 'Falta pieza para hoy o próximo día', act: 'go_prepick' });
    }
    if (terminadas.length) {
        alertas.push({ tipo: 'ok', ico: '✅', tit: `${terminadas.length} unidad(es) terminadas listas para entrega`, sub: 'Pendientes de entregar al cliente', act: 'go_abiertas' });
    }
    if (nsPend.length) {
        alertas.push({ tipo: 'warn', ico: '📞', tit: `${nsPend.length} No Show pendientes de rescate`, sub: 'Sin reagendar todavía', act: 'go_noshow' });
    }
    if (califBajas.length) {
        alertas.push({ tipo: 'err', ico: '⚠️', tit: `${califBajas.length} calificación(es) baja(s) este mes`, sub: 'Regular / Malo — requiere seguimiento', act: 'go_calif' });
    }

    root.innerHTML = `
        <div class="m-kpi-grid cols-3">
            <div class="m-kpi">
                <div class="m-kpi-lbl">Citas Hoy</div>
                <div class="m-kpi-val">${citasHoy.length}</div>
                <div class="m-kpi-sub">Rec: ${citasHoyRec.length}</div>
            </div>
            <div class="m-kpi">
                <div class="m-kpi-lbl">En Bahía</div>
                <div class="m-kpi-val" style="color:var(--warn);">${enTrabajo.length}</div>
                <div class="m-kpi-sub">Abiertas: ${abiertas.length}</div>
            </div>
            <div class="m-kpi">
                <div class="m-kpi-lbl">Sleeping</div>
                <div class="m-kpi-val" style="color:${sleeping.length ? 'var(--err)' : 'var(--ok)'};">${sleeping.length}</div>
                <div class="m-kpi-sub">≥ 1 día</div>
            </div>
        </div>

        <div class="m-kpi-grid">
            <div class="m-kpi">
                <div class="m-kpi-lbl">No Show Mes</div>
                <div class="m-kpi-val" style="color:${pctNS > metaNS ? 'var(--err)' : 'var(--ok)'};">${pctNS.toFixed(1)}%</div>
                <div class="m-kpi-sub">${mesNS.length} de ${mesProg.length} citas (meta ${metaNS}%)</div>
            </div>
            <div class="m-kpi">
                <div class="m-kpi-lbl">Confirm. Mañana</div>
                <div class="m-kpi-val" style="color:${proxPendConf.length === 0 ? 'var(--ok)' : 'var(--warn)'};">${proxAgendadas.length - proxPendConf.length}/${proxAgendadas.length}</div>
                <div class="m-kpi-sub">VP Mes: ${mxnFormat.format(montoVP)}</div>
            </div>
        </div>

        <div class="m-card">
            <div class="m-card-head">
                <h2 class="m-card-title">🚨 Radar de Atención Inmediata</h2>
                <span class="m-status-pill">${alertas.length} aviso(s)</span>
            </div>
            <div class="m-stack">
                ${alertas.length === 0
                    ? '<div class="m-muted" style="color:var(--ok); font-weight:700;">✓ Todo fluye sin bloqueos ni alertas críticas.</div>'
                    : alertas.map(a => `<button type="button" class="m-alert-item ${a.tipo === 'warn' ? 'a-warn' : (a.tipo === 'ok' ? 'a-ok' : '')}" data-alerta="${a.act}">
                        <div>
                            <div style="font-weight:800; font-size:0.86rem;">${a.ico} ${escapeHTML(a.tit)}</div>
                            <div class="m-muted">${escapeHTML(a.sub)}</div>
                        </div>
                        <span style="font-weight:800; font-size:1.1rem;">›</span>
                    </button>`).join('')}
            </div>
        </div>

        <div class="m-card">
            <div class="m-card-head">
                <h2 class="m-card-title">🔧 Trabajando Ahora en Bahía</h2>
                <span class="m-status-pill">${enTrabajo.length} activa(s)</span>
            </div>
            <div class="m-stack">
                ${enTrabajo.length === 0
                    ? '<div class="m-muted">Ninguna unidad con cronómetro activo en este momento.</div>'
                    : enTrabajo.map(o => `<div class="m-unit-card b-warn" data-open-ord="${o.id}" style="cursor:pointer;">
                        <div class="m-unit-top">
                            <div>${badgeMarcaHTML(o.marca)} <strong>${escapeHTML(o.modelo || '')}</strong></div>
                            <span class="m-status-pill" style="color:var(--ink); font-family:monospace;" data-live-timer="1" data-running="true" data-acc="${Number(o.tiempoAcumulado) || 0}" data-start="${Number(o.lastStartTime) || 0}">00:00:00</span>
                        </div>
                        <div class="m-unit-meta">
                            <span><strong>${escapeHTML(o.numeroOrden || 'Sin OS')}</strong> · ${escapeHTML(o.placas || 'S/P')}</span>
                            <span>👨‍🔧 ${escapeHTML(o.tecnicoNombre || 'Sin técnico')}</span>
                        </div>
                        <div class="m-muted">${(o.etiquetas || []).join('')} ${escapeHTML(o.detalle || '')}</div>
                    </div>`).join('')}
            </div>
        </div>

        ${sleeping.length > 0 ? `<div class="m-card">
            <div class="m-card-head">
                <h2 class="m-card-title">🔴 Unidades Sleeping Over</h2>
                <span class="m-status-pill" style="color:var(--err);">${sleeping.length} unidad(es)</span>
            </div>
            <div class="m-stack">
                ${sleeping.slice(0, 6).map(u => `<div class="m-unit-card b-err" data-open-ord="${u.id}" style="cursor:pointer;">
                    <div class="m-unit-top">
                        <div>${badgeMarcaHTML(u.marca)} <strong>${escapeHTML(u.modelo || '')}</strong> · ${escapeHTML(u.placas || 'S/P')}</div>
                        <span class="m-badge st-noshow">${u.diasEst} día(s)</span>
                    </div>
                    <div class="m-unit-meta">
                        <span>${escapeHTML(u.nombreCliente || '')}</span>
                        <span>${badgeEstatusHTML(u.status)}</span>
                    </div>
                    <div class="m-muted">Ingreso ${fmtFechaCorta(u.fecha)} · Téc: ${escapeHTML(u.tecnicoNombre || 'Libre')}</div>
                </div>`).join('')}
            </div>
        </div>` : ''}
    `;

    root.querySelectorAll('[data-alerta]').forEach(btn => {
        btn.addEventListener('click', () => {
            const act = btn.dataset.alerta;
            if (act === 'go_confirmar') { ctx.navegarModulo('CITAS', 'confirmar'); }
            else if (act === 'go_sleeping') { filtroOrd = 'SLEEPING'; ctx.cambiarTab('ordenes'); }
            else if (act === 'go_espera') { filtroOrd = 'ESPERA'; ctx.cambiarTab('ordenes'); }
            else if (act === 'go_abiertas') { filtroOrd = 'ABIERTAS'; ctx.cambiarTab('ordenes'); }
            else if (act === 'go_noshow') { filtroOrd = 'NOSHOW'; ctx.cambiarTab('ordenes'); }
            else if (act === 'go_prepick') { ctx.navegarModulo('REFACCIONES', 'prepick'); }
            else if (act === 'go_calif') { filtroOrd = 'ENTREGADAS'; ctx.cambiarTab('ordenes'); }
        });
    });

    root.querySelectorAll('[data-open-ord]').forEach(el => {
        el.addEventListener('click', () => {
            const cita = state.citas.find(c => c.id === el.dataset.openOrd);
            if (cita) abrirHojaGestionLider(cita, ctx);
        });
    });
}

function renderOrdenes(root, ctx) {
    const { state, filtrarPorMarca } = ctx;
    const hoy = hoyISO();
    const mesPref = hoy.slice(0, 7);

    let lista = filtrarPorMarca(state.citas);
    if (filtroOrd === 'ABIERTAS') lista = lista.filter(c => ESTATUS_ABIERTOS_TALLER.includes(c.status));
    else if (filtroOrd === 'SLEEPING') lista = lista.filter(c => ESTATUS_ABIERTOS_TALLER.includes(c.status) && c.fecha && c.fecha < hoy);
    else if (filtroOrd === 'ESPERA') lista = lista.filter(c => ['Esperando Refacción', 'Pieza Llegó', 'Esperando Autorización', 'Detenido'].includes(c.status));
    else if (filtroOrd === 'AGENDADAS') lista = lista.filter(c => c.status === 'Agendada' && c.fecha >= hoy);
    else if (filtroOrd === 'ENTREGADAS') lista = lista.filter(c => c.status === 'Entregado' && String(c.fechaEntrega || c.fecha || '').startsWith(mesPref));
    else if (filtroOrd === 'NOSHOW') lista = lista.filter(c => c.status === 'No Show');

    const q = busquedaOrd.trim().toLowerCase();
    if (q) {
        lista = lista.filter(c => `${c.numeroOrden || ''} ${c.nombreCliente || ''} ${c.placas || ''} ${c.vin || ''} ${c.modelo || ''} ${c.tecnicoNombre || ''} ${c.asesorNombre || ''}`.toLowerCase().includes(q));
    }
    lista.sort((a, b) => (b.fecha || '').localeCompare(a.fecha || '') || (a.hora || '').localeCompare(b.hora || ''));

    const chips = [
        ['ABIERTAS', 'En Taller'],
        ['SLEEPING', '🔴 Sleeping'],
        ['ESPERA', '⏸ Pausas / Ref.'],
        ['AGENDADAS', '📅 Agendadas'],
        ['ENTREGADAS', '✅ Entregadas'],
        ['NOSHOW', '❌ No Show']
    ];

    root.innerHTML = `
        <div class="m-pill-row">
            ${chips.map(([k, lbl]) => `<button type="button" class="m-chip ${filtroOrd === k ? 'activa' : ''}" data-lfil="${k}">${lbl}</button>`).join('')}
        </div>
        <input type="search" id="liderBuscarOrd" class="m-input" value="${escapeHTML(busquedaOrd)}" placeholder="Buscar orden, cliente, placas, técnico...">
        <div class="m-muted">${lista.length} registro(s) · Toca una tarjeta para gestionar o reasignar</div>
        <div class="m-stack">
            ${lista.length === 0
                ? '<div class="m-card m-muted" style="text-align:center;">Sin registros en este filtro.</div>'
                : lista.slice(0, 60).map(c => {
                    const dias = Math.max(0, diffDiasCalendario(c.fecha, c.status === 'Entregado' ? (c.fechaEntrega || c.fecha) : hoy));
                    const clsB = c.status === 'En Trabajo' ? 'b-warn' : (c.status === 'No Show' || dias >= 2 ? 'b-err' : (c.status === 'Terminado' || c.status === 'Entregado' ? 'b-ok' : 'b-info'));
                    return `<article class="m-unit-card ${clsB}" data-open-ord="${c.id}" style="cursor:pointer;">
                        <div class="m-unit-top">
                            <div>${badgeMarcaHTML(c.marca)} <strong>${escapeHTML(c.numeroOrden || 'Sin OS')}</strong> · ${escapeHTML(c.modelo || '')}</div>
                            ${badgeEstatusHTML(c.status)}
                        </div>
                        <div class="m-unit-meta">
                            <span><strong>${escapeHTML(c.nombreCliente || '')}</strong> · ${escapeHTML(c.placas || 'S/P')}</span>
                            <span>${fmtFechaCorta(c.fecha)} · ${dias === 0 ? 'Hoy' : `${dias}d`}</span>
                        </div>
                        <div class="m-unit-meta">
                            <span>👨‍💼 ${escapeHTML(c.asesorNombre || '—')}</span>
                            <span>👨‍🔧 ${escapeHTML(c.tecnicoNombre || 'Libre')} · ⏱ ${fmtMinutosCorto(c.tiempoAcumulado || 0)}</span>
                        </div>
                        ${c.calificacionCliente ? `<div class="m-muted">Calificación: <strong>${escapeHTML(c.calificacionCliente)}</strong> ${c.motivoCalificacion ? `— ${escapeHTML(c.motivoCalificacion)}` : ''}</div>` : ''}
                    </article>`;
                }).join('')}
        </div>
    `;

    root.querySelectorAll('[data-lfil]').forEach(b => {
        b.addEventListener('click', () => { filtroOrd = b.dataset.lfil; renderOrdenes(root, ctx); });
    });
    const inp = root.querySelector('#liderBuscarOrd');
    inp.addEventListener('input', () => { busquedaOrd = inp.value; renderOrdenes(root, ctx); });
    root.querySelectorAll('[data-open-ord]').forEach(el => {
        el.addEventListener('click', () => {
            const cita = state.citas.find(c => c.id === el.dataset.openOrd);
            if (cita) abrirHojaGestionLider(cita, ctx);
        });
    });
}

function abrirHojaGestionLider(cita, ctx) {
    const { state } = ctx;
    const tel = sanitizarTelefono(cita.telefono);
    const dias = Math.max(0, diffDiasCalendario(cita.fecha, cita.status === 'Entregado' ? (cita.fechaEntrega || cita.fecha) : hoyISO()));
    const tecnicos = (state.personal?.tecnicos || []).filter(t => t.activo !== false);
    const bit = Array.isArray(cita.bitacora) ? cita.bitacora : [];

    abrirHoja({
        titulo: `${cita.numeroOrden || 'Sin OS'} · ${cita.marca} ${cita.modelo}`,
        subtitulo: `${cita.nombreCliente} · Placas ${cita.placas || 'S/P'}`,
        bodyHTML: `
            ${renderStepperHTML(cita.status)}
            <div class="m-row-btns" style="margin-bottom:10px;">
                ${tel ? `<a class="m-btn m-btn-soft m-btn-sm" href="tel:${encodeURIComponent(tel)}">📞 Llamar</a>
                <a class="m-btn m-btn-wa m-btn-sm" target="_blank" rel="noopener" href="${construirUrlWhatsApp(tel)}">💬 WhatsApp</a>` : ''}
                ${cita.vin ? `<button type="button" class="m-btn m-btn-soft m-btn-sm" id="ldCopyVin">📋 VIN</button>` : ''}
                <button type="button" class="m-btn m-btn-dark m-btn-sm" id="ldEditarCita">✏️ Editar Cita</button>
            </div>

            <div class="m-meta-grid">
                <div class="m-meta-box"><span>Ingreso / Días</span><strong>${fmtFechaCorta(cita.fecha)} (${dias}d)</strong></div>
                <div class="m-meta-box"><span>Tiempo Taller</span><strong>${fmtMinutosCorto(cita.tiempoAcumulado || 0)}</strong></div>
                <div class="m-meta-box"><span>Asesor</span><strong>${escapeHTML(cita.asesorNombre || 'Sin asignar')}</strong></div>
                <div class="m-meta-box"><span>Técnico actual</span><strong>${escapeHTML(cita.tecnicoNombre || 'Libre')}</strong></div>
            </div>

            <div class="m-unit-detail" style="margin-bottom:12px;">
                <div class="m-muted" style="font-size:0.68rem; font-weight:800; text-transform:uppercase;">Servicio / Motivo</div>
                ${(cita.etiquetas || []).join('')} ${escapeHTML(cita.detalle || 'Sin detalle')}
            </div>

            <div class="m-stack">
                <div class="m-field">
                    <label for="ldSelTecnico">Reasignar Técnico</label>
                    <select id="ldSelTecnico" class="m-select">
                        <option value="">Libre (Cualquier bahía)</option>
                        ${tecnicos.map(t => `<option value="${escapeHTML(t.nombre)}" ${cita.tecnicoNombre === t.nombre ? 'selected' : ''}>${escapeHTML(t.nombre)} (${escapeHTML(t.bahia || 'Taller')})</option>`).join('')}
                    </select>
                </div>

                <div class="m-field">
                    <label for="ldSelEstatus">Cambiar Estatus</label>
                    <select id="ldSelEstatus" class="m-select">
                        ${['Agendada', ...ESTATUS_ABIERTOS_TALLER, 'Entregado', 'No Show'].map(st => `<option value="${st}" ${cita.status === st ? 'selected' : ''}>${st}</option>`).join('')}
                    </select>
                </div>

                <button type="button" id="ldGuardarCambios" class="m-btn m-btn-dark m-btn-full">💾 Guardar Técnico y Estatus</button>

                <div class="m-card" style="background:var(--bg); padding:10px;">
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
                        <strong style="font-size:0.78rem;">Bitácora (${bit.length})</strong>
                        <button type="button" id="ldBtnVoz" class="m-btn m-btn-soft m-btn-sm">🎤 Dictar</button>
                    </div>
                    ${bit.length ? `<div class="m-stack" style="gap:5px; margin-bottom:8px;">${bit.slice(-4).map(b => `<div style="background:#fff; border:1px solid var(--border); border-radius:9px; padding:7px; font-size:0.78rem;"><strong>${escapeHTML(b.autor)}</strong> <span class="m-muted">${escapeHTML(b.fechaHora)}</span><div>${escapeHTML(b.texto)}</div></div>`).join('')}</div>` : ''}
                    <div class="m-stack" style="gap:6px;">
                        <textarea id="ldNotaTxt" class="m-textarea" style="min-height:60px; background:#fff;" placeholder="Nota del Líder para el equipo..."></textarea>
                        <button type="button" id="ldGuardarNota" class="m-btn m-btn-soft m-btn-sm m-btn-full">+ Agregar Nota</button>
                    </div>
                </div>

                <button type="button" id="ldEliminar" class="m-btn m-btn-err m-btn-sm m-btn-full">🗑 Eliminar Registro Erróneo</button>
            </div>
        `,
        onMount: (body) => {
            body.querySelector('#ldCopyVin')?.addEventListener('click', () => copiarTexto(cita.vin, 'VIN copiado'));
            body.querySelector('#ldEditarCita')?.addEventListener('click', () => abrirHojaEditarCita(cita, state));
            body.querySelector('#ldBtnVoz')?.addEventListener('click', (e) => iniciarDictadoVoz(body.querySelector('#ldNotaTxt'), e.currentTarget));

            body.querySelector('#ldGuardarCambios').addEventListener('click', async (e) => {
                const btn = e.currentTarget;
                btn.disabled = true;
                btn.textContent = 'Guardando...';
                const nuevoTec = body.querySelector('#ldSelTecnico').value;
                const nuevoSt = body.querySelector('#ldSelEstatus').value;
                const patch = {
                    ...construirPatchCambioEstatus(cita, nuevoSt),
                    tecnicoNombre: nuevoTec
                };
                if (nuevoSt === 'Entregado' && !cita.fechaEntrega) {
                    patch.fechaEntrega = hoyISO();
                    patch.timestampEntrega = Date.now();
                }
                if (nuevoSt === 'Agendada' && cita.status === 'No Show') {
                    patch.tuvoNoShow = false;
                    patch.motivoNoShow = '';
                }
                try {
                    await updateDoc(doc(db, 'citas', cita.id), patch);
                    cerrarHoja();
                    mostrarToast('✓ Orden actualizada por Líder', 'ok');
                } catch (err) {
                    console.error(err);
                    mostrarToast('Error al guardar cambios', 'err');
                    btn.disabled = false;
                    btn.textContent = '💾 Guardar Técnico y Estatus';
                }
            });

            body.querySelector('#ldGuardarNota').addEventListener('click', async (e) => {
                const txt = body.querySelector('#ldNotaTxt').value.trim();
                if (!txt) return;
                const btn = e.currentTarget;
                btn.disabled = true;
                const nuevaBit = [...bit, { autor: 'Líder', fechaHora: new Date().toLocaleString('es-MX'), texto: txt }];
                try {
                    await updateDoc(doc(db, 'citas', cita.id), { bitacora: nuevaBit });
                    mostrarToast('✓ Nota agregada', 'ok');
                    abrirHojaGestionLider({ ...cita, bitacora: nuevaBit }, ctx);
                } catch {
                    mostrarToast('No se pudo guardar nota', 'err');
                    btn.disabled = false;
                }
            });

            body.querySelector('#ldEliminar').addEventListener('click', async () => {
                const ok = await confirmarAccion({
                    titulo: '¿Eliminar registro?',
                    mensaje: `Se borrará permanentemente ${cita.numeroOrden || cita.nombreCliente} y su inspección.`,
                    textoOk: 'Sí, eliminar',
                    peligro: true
                });
                if (!ok) return;
                try {
                    await deleteDoc(doc(db, 'citas', cita.id));
                    try { await deleteDoc(doc(db, 'inspecciones_tecnicas', cita.id)); } catch {}
                    mostrarToast('Registro eliminado', 'ok');
                } catch {
                    mostrarToast('No se pudo eliminar', 'err');
                }
            });
        }
    });
}

function renderEquipoYPersonal(root, ctx) {
    const { state, filtrarPorMarca } = ctx;
    const mesPref = hoyISO().slice(0, 7);
    const kpiMes = filtrarPorMarca(state.kpiTaller).filter(k => String(k.fecha || '').startsWith(mesPref));

    const porTec = new Map();
    kpiMes.forEach(k => {
        const nom = k.tecnicoNombre || 'Sin nombre';
        if (!porTec.has(nom)) porTec.set(nom, { ord: 0, seg: 0, pausas: 0 });
        const st = porTec.get(nom);
        st.ord++;
        st.seg += Number(k.tiempoTotalSegundos) || 0;
        st.pausas += Array.isArray(k.pausas) ? k.pausas.length : 0;
    });
    const maxOrd = Math.max(1, ...[...porTec.values()].map(x => x.ord));

    const asesores = state.personal?.asesores || [];
    const tecnicos = state.personal?.tecnicos || [];

    root.innerHTML = `
        <div class="m-card">
            <div class="m-card-head">
                <h2 class="m-card-title">📊 Productividad Técnicos (Mes)</h2>
                <span class="m-status-pill">${kpiMes.length} term.</span>
            </div>
            <div class="m-stack">
                ${porTec.size === 0
                    ? '<div class="m-muted">Aún no hay órdenes terminadas este mes.</div>'
                    : [...porTec.entries()].sort((a, b) => b[1].ord - a[1].ord).map(([nom, st]) => `
                        <div>
                            <div style="display:flex; justify-content:space-between; font-size:0.84rem;">
                                <strong>${escapeHTML(nom)}</strong>
                                <span><strong>${st.ord}</strong> órd. · prom ${fmtMinutosCorto(st.seg / st.ord)}</span>
                            </div>
                            <div class="m-bar-track"><div class="m-bar-fill" style="width:${Math.round((st.ord / maxOrd) * 100)}%;"></div></div>
                        </div>`).join('')}
            </div>
        </div>

        <div class="m-card">
            <div class="m-card-head">
                <h2 class="m-card-title">👨‍💼 Asesores y Claves</h2>
                <button type="button" class="m-btn m-btn-soft m-btn-sm" id="btnAddAseMob">+ Agregar</button>
            </div>
            <div id="boxCfgAse" class="m-stack"></div>
        </div>

        <div class="m-card">
            <div class="m-card-head">
                <h2 class="m-card-title">👨‍🔧 Técnicos (PIN / Bahía)</h2>
                <button type="button" class="m-btn m-btn-soft m-btn-sm" id="btnAddTecMob">+ Agregar</button>
            </div>
            <div id="boxCfgTec" class="m-stack"></div>
        </div>

        <button type="button" id="btnGuardarCfgMob" class="m-btn m-btn-dark m-btn-lg m-btn-full">💾 Guardar Personal y Claves</button>

        <div class="m-card" style="background:var(--bg);">
            <div class="m-muted" style="font-size:0.76rem; line-height:1.5;">
                <strong>Claves fijas del sistema:</strong><br>
                👑 <b>LIDER</b> (o MAIN / 0520) · 📅 <b>CITAS</b> / <b>CITASGAC</b> / <b>CITASGWM</b> · 🚗 <b>ASESOR</b> · 📦 <b>REF</b> · 🔧 <b>TECNICO</b>
            </div>
        </div>
    `;

    let draftAse = asesores.map(a => ({ ...a }));
    let draftTec = tecnicos.map(t => ({ ...t }));

    const syncDraft = () => {
        const na = [...root.querySelectorAll('.d-ase-nom')];
        const ca = [...root.querySelectorAll('.d-ase-cla')];
        if (na.length) {
            draftAse = na.map((el, i) => ({ id: draftAse[i]?.id || `ase_${Date.now()}_${i}`, nombre: el.value, clave: (ca[i]?.value || '').toUpperCase(), activo: true }));
        }
        const nt = [...root.querySelectorAll('.d-tec-nom')];
        const ct = [...root.querySelectorAll('.d-tec-cla')];
        const bt = [...root.querySelectorAll('.d-tec-bah')];
        if (nt.length) {
            draftTec = nt.map((el, i) => ({ id: draftTec[i]?.id || `tec_${Date.now()}_${i}`, nombre: el.value, clave: (ct[i]?.value || '').toUpperCase(), bahia: bt[i]?.value || `Bahía ${i + 1}`, activo: true }));
        }
    };

    const pintarListas = () => {
        root.querySelector('#boxCfgAse').innerHTML = draftAse.map((a, i) => `
            <div class="m-cfg-card">
                <input class="m-input span-all d-ase-nom" value="${escapeHTML(a.nombre)}" placeholder="Nombre del asesor">
                <input class="m-input span-2 d-ase-cla" value="${escapeHTML(a.clave)}" placeholder="Clave (ej. ASE1)" autocapitalize="characters" style="text-transform:uppercase;">
                <button type="button" class="m-btn m-btn-soft m-btn-sm" style="color:var(--err); padding:0;" data-rm-ase="${i}">✕</button>
            </div>`).join('');

        root.querySelector('#boxCfgTec').innerHTML = draftTec.map((t, i) => `
            <div class="m-cfg-card">
                <input class="m-input span-all d-tec-nom" value="${escapeHTML(t.nombre)}" placeholder="Nombre del técnico">
                <input class="m-input d-tec-cla" value="${escapeHTML(t.clave)}" placeholder="PIN" autocapitalize="characters" style="text-transform:uppercase;">
                <input class="m-input d-tec-bah" value="${escapeHTML(t.bahia || 'Bahía 1')}" placeholder="Bahía">
                <button type="button" class="m-btn m-btn-soft m-btn-sm" style="color:var(--err); padding:0;" data-rm-tec="${i}">✕</button>
            </div>`).join('');

        root.querySelectorAll('[data-rm-ase]').forEach(b => b.addEventListener('click', () => {
            syncDraft(); draftAse.splice(Number(b.dataset.rmAse), 1); pintarListas();
        }));
        root.querySelectorAll('[data-rm-tec]').forEach(b => b.addEventListener('click', () => {
            syncDraft(); draftTec.splice(Number(b.dataset.rmTec), 1); pintarListas();
        }));
    };

    pintarListas();

    root.querySelector('#btnAddAseMob').addEventListener('click', () => {
        syncDraft();
        draftAse.push({ id: `ase_${Date.now()}`, nombre: '', clave: '', activo: true });
        pintarListas();
    });
    root.querySelector('#btnAddTecMob').addEventListener('click', () => {
        syncDraft();
        draftTec.push({ id: `tec_${Date.now()}`, nombre: '', clave: '', bahia: `Bahía ${draftTec.length + 1}`, activo: true });
        pintarListas();
    });

    root.querySelector('#btnGuardarCfgMob').addEventListener('click', async (e) => {
        syncDraft();
        const aseOk = draftAse.map((a, i) => ({ id: a.id || `ase_${i}`, nombre: a.nombre.trim(), clave: a.clave.toUpperCase().trim(), activo: true })).filter(a => a.nombre && a.clave);
        const tecOk = draftTec.map((t, i) => ({ id: t.id || `tec_${i}`, nombre: t.nombre.trim(), clave: t.clave.toUpperCase().trim(), bahia: (t.bahia || `Bahía ${i + 1}`).trim(), activo: true })).filter(t => t.nombre && t.clave);

        const usadas = new Set();
        for (const p of [...aseOk, ...tecOk]) {
            if (CLAVES_RESERVADAS.has(p.clave)) {
                mostrarToast(`La clave "${p.clave}" está reservada por el sistema`, 'err');
                return;
            }
            if (usadas.has(p.clave)) {
                mostrarToast(`Clave duplicada: "${p.clave}"`, 'err');
                return;
            }
            usadas.add(p.clave);
        }

        const btn = e.currentTarget;
        btn.disabled = true;
        btn.textContent = 'Guardando...';
        try {
            await guardarConfigPersonal({ asesores: aseOk, tecnicos: tecOk });
            mostrarToast('✓ Personal y claves guardados en la nube', 'ok');
        } catch {
            mostrarToast('Error al guardar personal', 'err');
        } finally {
            btn.disabled = false;
            btn.textContent = '💾 Guardar Personal y Claves';
        }
    });
}

function renderOperarModulos(root, ctx) {
    root.innerHTML = `
        <div class="m-card">
            <h2 class="m-card-title" style="margin-bottom:4px;">⚡ Entrar a Operar Cualquier Área</h2>
            <p class="m-muted">Como Líder puedes entrar directo a cualquier perfil sin cerrar sesión y volver con un toque.</p>
        </div>
        <div class="m-module-grid">
            <button type="button" class="m-module-tile" data-go-mod="CITAS">
                <span class="m-ico">📅</span>
                <strong>Citas BDC</strong>
                <span>Agendar, Pre-picking, Rescate y Pieza Llegó</span>
            </button>
            <button type="button" class="m-module-tile" data-go-mod="ASESOR">
                <span class="m-ico">🚗</span>
                <strong>Asesor</strong>
                <span>Recepción, Sin Cita, Órdenes y Entrega</span>
            </button>
            <button type="button" class="m-module-tile" data-go-mod="REFACCIONES">
                <span class="m-ico">📦</span>
                <strong>Refacciones</strong>
                <span>Validar Pre-picking, Cotizar y Piezas</span>
            </button>
            <button type="button" class="m-module-tile" data-go-mod="TECNICO">
                <span class="m-ico">🔧</span>
                <strong>Área Técnica</strong>
                <span>Bahía en vivo, Cronómetro y Checklist</span>
            </button>
        </div>
    `;
    root.querySelectorAll('[data-go-mod]').forEach(btn => {
        btn.addEventListener('click', () => ctx.navegarModulo(btn.dataset.goMod));
    });
}
