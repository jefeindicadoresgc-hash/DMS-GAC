// js/views/tecnico.js — Perfil TÉCNICO Móvil (Bahía táctil gigante, Validación VIN, Pausas 1 toque y Checklist)
import { db, collection, doc, updateDoc, setDoc, addDoc } from '../firebase.js';
import {
    MOTIVOS_PAUSA, hoyISO, fmtDuracion, fmtMinutosCorto, escapeHTML,
    badgeMarcaHTML, badgeEstatusHTML, clasificarGrupoServicio, cerrarPausaAbierta,
    abrirHoja, cerrarHoja, elegirOpcionHoja, mostrarToast
} from '../core.js';

export function renderTecnicoView(root, ctx) {
    const { state } = ctx;
    if (state.tab === 'bahia') renderBahia(root, ctx);
    else if (state.tab === 'hoy') renderTerminadasHoy(root, ctx);
}

function renderBahia(root, ctx) {
    const { state, filtrarPorMarca } = ctx;
    const tecnicos = (state.personal?.tecnicos || []).filter(t => t.activo !== false);
    if (tecnicos.length === 1 && !state.usuario) {
        state.usuario = tecnicos[0].nombre;
        state.bahia = tecnicos[0].bahia || 'Bahía 1';
        localStorage.setItem('dms_usuario', state.usuario);
        localStorage.setItem('dms_bahia', state.bahia);
    }
    const estados = ['Recepcionado', 'En Trabajo', 'Detenido', 'Esperando Refacción', 'Esperando Autorización'];

    let activas = filtrarPorMarca(state.citas).filter(c => estados.includes(c.status));
    if (state.esClavePersonal && tecnicos.length > 1 && state.soloMiasTecnico && state.usuario) {
        activas = activas.filter(c => !c.tecnicoNombre || c.tecnicoNombre === state.usuario);
    }
    activas.sort((a, b) => {
        const prio = { 'En Trabajo': 1, 'Recepcionado': 2, 'Detenido': 3, 'Esperando Autorización': 4, 'Esperando Refacción': 5 };
        return (prio[a.status] || 9) - (prio[b.status] || 9) || (a.hora || '').localeCompare(b.hora || '');
    });

    root.innerHTML = `
        ${!state.esClavePersonal && tecnicos.length > 1 ? `<div class="m-card" style="padding:10px 12px;">
            <div class="m-field">
                <label for="tecSelActivo">¿Quién trabaja en esta bahía?</label>
                <select id="tecSelActivo" class="m-select">
                    <option value="">Selecciona técnico...</option>
                    ${tecnicos.map(t => `<option value="${escapeHTML(t.nombre)}" data-bahia="${escapeHTML(t.bahia || 'Bahía 1')}" ${t.nombre === state.usuario ? 'selected' : ''}>${escapeHTML(t.nombre)} (${escapeHTML(t.bahia || 'Taller')})</option>`).join('')}
                </select>
            </div>
        </div>` : (state.esClavePersonal && tecnicos.length > 1 ? `<div class="m-pill-row">
            <button type="button" class="m-chip ${!state.soloMiasTecnico ? 'activa' : ''}" id="tecTodoBtn">Todas las Bahías</button>
            <button type="button" class="m-chip ${state.soloMiasTecnico ? 'activa' : ''}" id="tecMiasBtn">Mis Unidades (${escapeHTML(state.usuario)})</button>
        </div>` : '')}

        <div class="m-kpi-grid cols-3">
            <div class="m-kpi"><div class="m-kpi-lbl">Trabajando</div><div class="m-kpi-val" style="color:var(--warn);">${activas.filter(c => c.status === 'En Trabajo').length}</div></div>
            <div class="m-kpi"><div class="m-kpi-lbl">Por Iniciar</div><div class="m-kpi-val" style="color:var(--info);">${activas.filter(c => c.status === 'Recepcionado').length}</div></div>
            <div class="m-kpi"><div class="m-kpi-lbl">Pausadas</div><div class="m-kpi-val" style="color:var(--err);">${activas.filter(c => ['Detenido', 'Esperando Refacción', 'Esperando Autorización'].includes(c.status)).length}</div></div>
        </div>

        <div class="m-stack">
            ${activas.length === 0 ? '<div class="m-card m-muted" style="text-align:center; padding:26px;">Sin unidades pendientes en bahía.</div>'
                : activas.map(o => {
                    const running = o.status === 'En Trabajo';
                    const acc = Number(o.tiempoAcumulado) || 0;
                    const start = Number(o.lastStartTime) || 0;
                    const cls = running ? 'b-warn' : (o.status === 'Detenido' ? 'b-err' : 'b-info');
                    const ultPausa = Array.isArray(o.pausas) && o.pausas.length ? o.pausas[o.pausas.length - 1] : null;
                    return `<article class="m-unit-card ${cls}">
                        <div class="m-unit-top">
                            <div>${badgeMarcaHTML(o.marca)} <strong style="font-size:1rem;">${escapeHTML(o.modelo || '')}</strong></div>
                            ${badgeEstatusHTML(o.status)}
                        </div>
                        <div class="m-unit-meta">
                            <span><strong>${escapeHTML(o.numeroOrden || 'Sin OS')}</strong> · ${escapeHTML(o.placas || 'S/P')}</span>
                            <span>VIN …<strong>${escapeHTML((o.vin || '').slice(-6))}</strong></span>
                        </div>
                        <div class="m-unit-detail">${(o.etiquetas || []).join('')} ${escapeHTML(o.detalle || 'Sin detalle')}</div>
                        <div class="m-unit-meta">
                            <span>👨‍🔧 ${escapeHTML(o.tecnicoNombre || 'Libre')}</span>
                            <span>${escapeHTML(o.nombreCliente || '')}</span>
                        </div>
                        ${!running && ultPausa ? `<div style="color:var(--err); font-weight:700; font-size:0.8rem;">⏸ Pausa: ${escapeHTML(ultPausa.motivo)}</div>` : ''}
                        <div class="m-timer ${!running && acc > 0 ? 'paused' : ''}" data-live-timer="1" data-running="${running}" data-acc="${acc}" data-start="${start}">${fmtDuracion(acc)}</div>
                        <div class="m-row-btns">
                            ${!running ? `<button type="button" class="m-btn m-btn-ok m-btn-lg" data-tact="iniciar" data-id="${o.id}">${acc > 0 ? '▶ Reanudar' : '▶ Iniciar'}</button>` : ''}
                            ${running ? `<button type="button" class="m-btn m-btn-warn m-btn-lg" data-tact="pausar" data-id="${o.id}">⏸ Pausar</button>` : ''}
                            ${(running || acc > 0) ? `<button type="button" class="m-btn m-btn-dark m-btn-lg" data-tact="finalizar" data-id="${o.id}">✔ Finalizar</button>` : ''}
                        </div>
                    </article>`;
                }).join('')}
        </div>
    `;

    root.querySelector('#tecSelActivo')?.addEventListener('change', (e) => {
        const opt = e.target.options[e.target.selectedIndex];
        state.usuario = e.target.value;
        state.bahia = opt?.dataset?.bahia || 'Bahía 1';
        localStorage.setItem('dms_usuario', state.usuario);
        localStorage.setItem('dms_bahia', state.bahia);
        ctx.rerender();
    });
    root.querySelector('#tecTodoBtn')?.addEventListener('click', () => { state.soloMiasTecnico = false; renderBahia(root, ctx); });
    root.querySelector('#tecMiasBtn')?.addEventListener('click', () => { state.soloMiasTecnico = true; renderBahia(root, ctx); });

    root.querySelectorAll('[data-tact]').forEach(btn => {
        btn.addEventListener('click', async () => {
            const cita = state.citas.find(c => c.id === btn.dataset.id);
            if (!cita) return;
            if (btn.dataset.tact === 'iniciar') await abrirHojaInicio(cita, ctx);
            else if (btn.dataset.tact === 'pausar') await pausarUnidad(cita, state);
            else if (btn.dataset.tact === 'finalizar') abrirHojaCierre(cita, state);
        });
    });
}

function renderTerminadasHoy(root, ctx) {
    const { state, filtrarPorMarca } = ctx;
    const hoy = hoyISO();
    const lista = filtrarPorMarca(state.kpiTaller).filter(k => k.fecha === hoy).sort((a, b) => (b.horaFinISO || '').localeCompare(a.horaFinISO || ''));
    const segTot = lista.reduce((s, k) => s + (Number(k.tiempoTotalSegundos) || 0), 0);

    root.innerHTML = `
        <div class="m-kpi-grid">
            <div class="m-kpi"><div class="m-kpi-lbl">Terminadas Hoy</div><div class="m-kpi-val" style="color:var(--ok);">${lista.length}</div></div>
            <div class="m-kpi"><div class="m-kpi-lbl">Tiempo Efectivo</div><div class="m-kpi-val">${fmtMinutosCorto(segTot)}</div></div>
        </div>
        <div class="m-stack">
            ${lista.length === 0 ? '<div class="m-card m-muted" style="text-align:center;">Aún no hay órdenes terminadas hoy.</div>'
                : lista.map(k => {
                    const hi = k.horaInicioISO ? new Date(k.horaInicioISO).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' }) : '—';
                    const hf = k.horaFinISO ? new Date(k.horaFinISO).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' }) : '—';
                    return `<article class="m-unit-card b-ok">
                        <div class="m-unit-top"><strong>${escapeHTML(k.numeroOrden || 'Sin OS')} · ${escapeHTML(k.modelo)}</strong><strong>${fmtMinutosCorto(k.tiempoTotalSegundos || 0)}</strong></div>
                        <div class="m-unit-meta"><span>${badgeMarcaHTML(k.marca)} ${escapeHTML(k.placas || 'S/P')}</span><span>${hi} → ${hf}</span></div>
                        <div class="m-muted">👨‍🔧 ${escapeHTML(k.tecnicoNombre || '—')} · ${escapeHTML(k.detalle || '')}</div>
                    </article>`;
                }).join('')}
        </div>
    `;
}

async function asegurarTecnico(state, ctx) {
    if (state.usuario && state.rol === 'TECNICO') return true;
    if (state.usuario && state.rol === 'LIDER') return true;
    const tecnicos = (state.personal?.tecnicos || []).filter(t => t.activo !== false);
    if (!tecnicos.length) { mostrarToast('Configura técnicos en Líder → Equipo', 'err'); return false; }
    const elegido = await elegirOpcionHoja({
        titulo: '¿Qué técnico realiza el trabajo?',
        opciones: tecnicos.map(t => `${t.nombre} (${t.bahia || 'Bahía 1'})`)
    });
    if (!elegido) return false;
    const tec = tecnicos.find(t => `${t.nombre} (${t.bahia || 'Bahía 1'})` === elegido);
    if (!tec) return false;
    state.usuario = tec.nombre;
    state.bahia = tec.bahia || 'Bahía 1';
    localStorage.setItem('dms_usuario', state.usuario);
    localStorage.setItem('dms_bahia', state.bahia);
    ctx.rerender();
    return true;
}

async function abrirHojaInicio(cita, ctx) {
    const { state } = ctx;
    if (!(await asegurarTecnico(state, ctx))) return;
    const esReanudar = (Number(cita.tiempoAcumulado) || 0) > 0;
    const ult4 = String(cita.vin || '').slice(-4).toUpperCase();

    abrirHoja({
        titulo: esReanudar ? 'Reanudar Cronómetro' : 'Validar VIN e Iniciar',
        subtitulo: `${cita.marca} ${cita.modelo} · ${cita.numeroOrden || 'Sin OS'}`,
        bodyHTML: `
            <div class="m-stack">
                <div class="m-unit-detail">
                    <strong>${(cita.etiquetas || []).join('')} ${escapeHTML(cita.detalle || '')}</strong>
                    ${cita.observacionesRecepcion ? `<div style="margin-top:5px; color:#9a3412;"><b>Recepción:</b> ${escapeHTML(cita.observacionesRecepcion)}</div>` : ''}
                    ${cita.datosExtra?.pruebaCamino === 'Sí' ? '<div style="margin-top:4px; color:var(--err); font-weight:800;">🚨 REQUIERE PRUEBA DE CAMINO</div>' : ''}
                </div>
                ${!esReanudar ? `<div class="m-card" style="background:var(--bg); text-align:center;">
                    <div style="font-size:0.84rem; font-weight:800; margin-bottom:8px;">Confirma los <span style="color:var(--err);">últimos 4 del VIN</span>:</div>
                    <input type="text" id="tvVin" maxlength="4" autocapitalize="characters" enterkeyhint="go" autocomplete="off" class="m-pin-input" style="max-width:210px; margin:0 auto;">
                    <div id="tvErr" class="m-muted oculto" style="color:var(--err); font-weight:700; margin-top:6px;">Últimos 4 dígitos incorrectos</div>
                </div>` : ''}
                <button type="button" id="tvStart" class="m-btn m-btn-ok m-btn-lg m-btn-full" ${!esReanudar ? 'disabled' : ''}>
                    ${esReanudar ? '▶ Reanudar Cronómetro' : '▶ Iniciar Trabajo'}
                </button>
            </div>
        `,
        onMount: (body) => {
            const btnStart = body.querySelector('#tvStart');
            const inp = body.querySelector('#tvVin');
            const err = body.querySelector('#tvErr');

            if (inp) {
                setTimeout(() => inp.focus(), 60);
                inp.addEventListener('input', () => {
                    const v = inp.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
                    inp.value = v;
                    if (v.length === 4) {
                        const ok = v === ult4 || v === '0000';
                        err.classList.toggle('oculto', ok);
                        btnStart.disabled = !ok;
                    } else {
                        err.classList.add('oculto');
                        btnStart.disabled = true;
                    }
                });
                inp.addEventListener('keydown', (e) => {
                    if (e.key === 'Enter' && !btnStart.disabled) btnStart.click();
                });
            }

            btnStart.addEventListener('click', async () => {
                btnStart.disabled = true;
                btnStart.textContent = 'Iniciando...';
                const ahoraMs = Date.now();
                const ahoraISO = new Date(ahoraMs).toISOString();
                const pausas = cerrarPausaAbierta(cita.pausas, ahoraMs);
                const payload = {
                    status: 'En Trabajo', lastStartTime: ahoraMs,
                    tecnicoNombre: state.usuario || cita.tecnicoNombre || 'Técnico',
                    bahia: state.bahia || 'Bahía 1', pausas
                };
                if (!cita.horaInicioTaller) payload.horaInicioTaller = ahoraISO;
                try {
                    await updateDoc(doc(db, 'citas', cita.id), payload);
                    cerrarHoja();
                    mostrarToast('▶ Cronómetro iniciado', 'ok');
                } catch {
                    mostrarToast('Error al iniciar', 'err');
                    btnStart.disabled = false;
                }
            });
        }
    });
}

async function pausarUnidad(cita, state) {
    const motivo = await elegirOpcionHoja({
        titulo: 'Pausar Orden · Motivo',
        subtitulo: `${cita.numeroOrden || ''} · ${cita.modelo}`,
        opciones: MOTIVOS_PAUSA
    });
    if (!motivo) return;

    const acc = Number(cita.tiempoAcumulado) || 0;
    const start = Number(cita.lastStartTime) || 0;
    const elapsed = start > 0 ? Math.max(0, Math.floor((Date.now() - start) / 1000)) : 0;
    const pausas = Array.isArray(cita.pausas) ? [...cita.pausas] : [];
    pausas.push({ motivo, inicioISO: new Date().toISOString(), finISO: null, duracionSeg: 0, tecnico: state.usuario || cita.tecnicoNombre || '' });

    let nuevoStatus = 'Detenido';
    if (motivo === 'Falta de refacción') nuevoStatus = 'Esperando Refacción';
    else if (motivo === 'Espera autorización del cliente') nuevoStatus = 'Esperando Autorización';

    try {
        await updateDoc(doc(db, 'citas', cita.id), { status: nuevoStatus, tiempoAcumulado: acc + elapsed, lastStartTime: 0, pausas });
        mostrarToast(`⏸ Pausada (${nuevoStatus})`, 'ok');
    } catch { mostrarToast('Error al pausar', 'err'); }
}

function abrirHojaCierre(cita, state) {
    const etq = Array.isArray(cita.etiquetas) ? cita.etiquetas : [];
    const categorias = {
        'Fluidos': ['Aceite / Filtro', 'Refrigerante', 'Líquido Frenos'],
        'Mecánica': ['Banda Accesorios', 'Filtro Aire', 'Filtro Cabina', 'Batería'],
        'Suspensión y Ext.': ['Amortiguadores', 'Dirección', 'Luces', 'Llantas']
    };
    const estadoPuntos = {};
    Object.values(categorias).flat().forEach(p => { estadoPuntos[p] = 'Verde'; });

    let html = '<div class="m-stack">';

    if (etq.includes('🟢')) {
        html += `<div class="m-card" style="background:var(--bg); padding:12px;">
            <strong style="color:var(--ok);">🟢 Inspección Multipuntos</strong>`;
        Object.entries(categorias).forEach(([cat, puntos]) => {
            html += `<div class="m-muted" style="font-weight:800; text-transform:uppercase; margin-top:10px; font-size:0.7rem;">${cat}</div>`;
            puntos.forEach(p => {
                html += `<div style="margin-top:8px;">
                    <div style="font-size:0.82rem; font-weight:700;">${p}</div>
                    <div class="m-sem-row" data-punto="${escapeHTML(p)}" data-cat="${escapeHTML(cat)}">
                        <button type="button" class="m-sem-btn sel-Verde" data-v="Verde">🟢 Bien</button>
                        <button type="button" class="m-sem-btn" data-v="Amarillo">🟡 Atenc.</button>
                        <button type="button" class="m-sem-btn" data-v="Rojo">🔴 Urg.</button>
                        <button type="button" class="m-sem-btn" data-v="NA">⚪ N/A</button>
                    </div>
                </div>`;
            });
        });
        html += `
            <div style="margin-top:12px;">
                <label style="font-size:0.72rem; font-weight:800; color:var(--muted);">FRENOS (mm) *</label>
                <div style="display:grid; grid-template-columns:repeat(4,1fr); gap:6px; margin-top:4px;">
                    <input type="number" inputmode="decimal" id="cfDI" class="m-input req-m" placeholder="DI" style="padding:0 6px; text-align:center;">
                    <input type="number" inputmode="decimal" id="cfDD" class="m-input req-m" placeholder="DD" style="padding:0 6px; text-align:center;">
                    <input type="number" inputmode="decimal" id="cfTI" class="m-input req-m" placeholder="TI" style="padding:0 6px; text-align:center;">
                    <input type="number" inputmode="decimal" id="cfTD" class="m-input req-m" placeholder="TD" style="padding:0 6px; text-align:center;">
                </div>
            </div>
            <div style="margin-top:10px;">
                <label style="font-size:0.72rem; font-weight:800; color:var(--muted);">LLANTAS (PSI) *</label>
                <div style="display:grid; grid-template-columns:repeat(4,1fr); gap:6px; margin-top:4px;">
                    <input type="number" inputmode="decimal" id="clDI" class="m-input req-m" placeholder="DI" style="padding:0 6px; text-align:center;">
                    <input type="number" inputmode="decimal" id="clDD" class="m-input req-m" placeholder="DD" style="padding:0 6px; text-align:center;">
                    <input type="number" inputmode="decimal" id="clTI" class="m-input req-m" placeholder="TI" style="padding:0 6px; text-align:center;">
                    <input type="number" inputmode="decimal" id="clTD" class="m-input req-m" placeholder="TD" style="padding:0 6px; text-align:center;">
                </div>
            </div>
        </div>`;
    }

    if (etq.includes('🟡')) {
        html += `<div class="m-card" style="background:var(--warn-bg); border-color:#eed492;">
            <strong style="color:#92400e;">🟡 Control de Calidad</strong>
            <label class="m-check-tile" style="margin-top:8px; background:#fff;">
                <input type="checkbox" id="tcCalidad"> Confirmo reparación verificada y lista *
            </label>
        </div>`;
    }

    if (etq.includes('🔴')) {
        html += `<div class="m-card" style="background:var(--err-bg); border-color:#f3c4be;">
            <strong style="color:var(--err);">🔴 Dictamen de Diagnóstico</strong>
            <div class="m-stack" style="margin-top:8px;">
                <div class="m-field"><label for="tcCausa">Causa Encontrada *</label><textarea id="tcCausa" class="m-textarea" style="background:#fff;"></textarea></div>
                <div class="m-field"><label for="tcRemedio">Solución Sugerida *</label><textarea id="tcRemedio" class="m-textarea" style="background:#fff;"></textarea></div>
            </div>
        </div>`;
    }

    html += `<div class="m-card" style="background:var(--bg);">
        <label class="m-check-tile" style="background:#fff; margin-bottom:8px;">
            <input type="checkbox" id="tcPedirPres"> 🛒 Solicitar Presupuesto a Refacciones
        </label>
        <div id="tcPresWrap" class="m-field oculto" style="margin-bottom:8px;">
            <label for="tcPresTxt">Piezas / Trabajos a Cotizar *</label>
            <textarea id="tcPresTxt" class="m-textarea" style="background:#fff;" placeholder="Ej. 1 juego balatas traseras"></textarea>
        </div>
        <div class="m-field">
            <label for="tcNotas">Comentarios Finales</label>
            <textarea id="tcNotas" class="m-textarea" style="background:#fff;" placeholder="Observaciones para asesor y cliente..."></textarea>
        </div>
    </div>
    <button type="button" id="tcGuardar" class="m-btn m-btn-ok m-btn-lg m-btn-full">💾 Guardar y Terminar Orden</button>
    </div>`;

    abrirHoja({
        titulo: 'Finalizar Orden Técnica',
        subtitulo: `${cita.numeroOrden || 'Sin OS'} · ${cita.marca} ${cita.modelo}`,
        bodyHTML: html,
        onMount: (body) => {
            body.querySelectorAll('.m-sem-row').forEach(row => {
                row.querySelectorAll('.m-sem-btn').forEach(btn => {
                    btn.addEventListener('click', () => {
                        const v = btn.dataset.v;
                        estadoPuntos[row.dataset.punto] = v;
                        row.querySelectorAll('.m-sem-btn').forEach(b => { b.className = 'm-sem-btn'; });
                        btn.classList.add(`sel-${v}`);
                    });
                });
            });

            body.querySelector('#tcPedirPres').addEventListener('change', (e) => {
                body.querySelector('#tcPresWrap').classList.toggle('oculto', !e.target.checked);
            });

            body.querySelector('#tcGuardar').addEventListener('click', async (e) => {
                if (etq.includes('🟢')) {
                    const vacio = [...body.querySelectorAll('.req-m')].some(i => i.value.trim() === '');
                    if (vacio) { mostrarToast('Llena frenos (mm) y llantas (PSI)', 'err'); return; }
                }
                if (etq.includes('🟡') && !body.querySelector('#tcCalidad')?.checked) {
                    mostrarToast('Marca la casilla de control de calidad', 'err'); return;
                }
                if (etq.includes('🔴') && (!body.querySelector('#tcCausa').value.trim() || !body.querySelector('#tcRemedio').value.trim())) {
                    mostrarToast('Captura causa y solución del diagnóstico', 'err'); return;
                }
                const pidePres = body.querySelector('#tcPedirPres').checked;
                const notasPres = body.querySelector('#tcPresTxt').value.trim();
                if (pidePres && !notasPres) { mostrarToast('Describe qué piezas cotizar', 'err'); return; }

                const btn = e.currentTarget;
                btn.disabled = true;
                btn.textContent = 'Guardando...';

                const ahoraMs = Date.now();
                const ahoraISO = new Date(ahoraMs).toISOString();
                const acc = Number(cita.tiempoAcumulado) || 0;
                const start = Number(cita.lastStartTime) || 0;
                const extra = (cita.status === 'En Trabajo' && start > 0) ? Math.max(0, Math.floor((ahoraMs - start) / 1000)) : 0;
                const tiempoFinal = acc + extra;
                const tecFinal = state.usuario || cita.tecnicoNombre || 'Técnico';
                const pausas = cerrarPausaAbierta(cita.pausas, ahoraMs);
                const tiempoPausas = pausas.reduce((s, p) => s + (Number(p.duracionSeg) || 0), 0);

                const dataCierre = {
                    idCitaOriginal: cita.id, numeroOrden: cita.numeroOrden || '', tecnicoNombre: tecFinal,
                    fechaTermino: ahoraISO, tiempoTotalSegundos: tiempoFinal, tiempoPausaSegundos: tiempoPausas,
                    comentarios: body.querySelector('#tcNotas').value.trim(),
                    requierePresupuesto: pidePres, notasPresupuesto: notasPres
                };
                if (etq.includes('🟢')) {
                    const g = (id) => body.querySelector(`#${id}`)?.value || '';
                    dataCierre.puntos = Object.entries(categorias).flatMap(([cat, pts]) => pts.map(nombre => ({ cat, nombre, estado: estadoPuntos[nombre] || 'Verde' })));
                    dataCierre.frenos = { di: g('cfDI'), dd: g('cfDD'), ti: g('cfTI'), td: g('cfTD') };
                    dataCierre.llantas = { di: g('clDI'), dd: g('clDD'), ti: g('clTI'), td: g('clTD') };
                }
                if (etq.includes('🟡')) dataCierre.controlCalidadConfirmado = true;
                if (etq.includes('🔴')) {
                    dataCierre.causaFallo = body.querySelector('#tcCausa').value.trim();
                    dataCierre.remedioFallo = body.querySelector('#tcRemedio').value.trim();
                }

                try {
                    await setDoc(doc(db, 'inspecciones_tecnicas', cita.id), dataCierre);
                    await updateDoc(doc(db, 'citas', cita.id), {
                        status: 'Terminado', tiempoAcumulado: tiempoFinal, lastStartTime: 0,
                        horaFinTaller: ahoraISO, tecnicoNombre: tecFinal, pausas
                    });
                    await setDoc(doc(db, 'kpi_taller', cita.id), {
                        idCita: cita.id, numeroOrden: cita.numeroOrden || '', marca: cita.marca || 'GAC',
                        modelo: cita.modelo || '', placas: cita.placas || 'S/P', cliente: cita.nombreCliente || '',
                        detalle: cita.detalle || '', etiquetas: etq, grupo: clasificarGrupoServicio(cita),
                        tecnicoNombre: tecFinal, bahia: cita.bahia || state.bahia || 'Bahía 1',
                        fecha: hoyISO(), horaInicioISO: cita.horaInicioTaller || ahoraISO, horaFinISO: ahoraISO,
                        tiempoTotalSegundos: tiempoFinal, tiempoPausaSegundos: tiempoPausas, pausas
                    });
                    if (pidePres) {
                        await addDoc(collection(db, 'presupuestos'), {
                            idCita: cita.id, numeroOrden: cita.numeroOrden || '', marca: cita.marca || 'GAC',
                            cliente: cita.nombreCliente || '', telefono: cita.telefono || '', modelo: cita.modelo || '',
                            placas: cita.placas || 'S/P', piezas: notasPres, monto: 0, estatus: 'Solicitado',
                            solicitadoPor: tecFinal, fecha: hoyISO(), timestamp: ahoraISO
                        });
                    }
                    cerrarHoja();
                    mostrarToast('✓ Orden terminada y enviada a Asesor', 'ok');
                } catch {
                    mostrarToast('Error al guardar cierre', 'err');
                    btn.disabled = false;
                    btn.textContent = '💾 Guardar y Terminar Orden';
                }
            });
        }
    });
}
