// js/editar-cita.js — Hoja móvil de edición completa de citas (exclusivo para perfil LÍDER)
import { db, doc, updateDoc } from './firebase.js';
import {
    catalogoServicios, obtenerPrecioServicio, obtenerPreciosServicio,
    obtenerKmsModelo, obtenerPaquetesMarca, obtenerPaqueteDefault, nombrePaqueteServicio
} from './catalogo.js';
import {
    ESTATUS_ABIERTOS_TALLER, hoyISO, horariosParaFecha, parseISOFecha,
    escapeHTML, mxnFormat, sanitizarTelefono, construirPatchCambioEstatus,
    abrirHoja, cerrarHoja, mostrarToast
} from './core.js';

function mapaHorasOcupadasEdit(citas, fechaStr, excluirId) {
    const mapa = new Map();
    (citas || []).forEach(c => {
        if (c.id !== excluirId && c.fecha === fechaStr && c.status !== 'No Show' && c.status !== 'Cancelada' && c.hora) {
            mapa.set(c.hora, c.marca || 'OCUP');
        }
    });
    return mapa;
}

export function abrirHojaEditarCita(cita, state, onSaved = null) {
    if (!cita || state?.rol !== 'LIDER') {
        mostrarToast('Solo el perfil Líder puede editar citas', 'err');
        return;
    }

    const marcaIni = catalogoServicios[cita.marca] ? cita.marca : 'GAC';
    const etq = Array.isArray(cita.etiquetas) ? cita.etiquetas : [];
    const tieneMant = etq.includes('🟢') || Number(cita.kmServicio) > 0;
    const tieneRep = etq.includes('🟡');
    const tieneDiag = etq.includes('🔴');
    const tieneGar = Boolean(cita.esGarantia);
    const asesores = (state.personal?.asesores || []).filter(a => a.activo !== false);
    const tecnicos = (state.personal?.tecnicos || []).filter(t => t.activo !== false);
    const estatusOpts = ['Agendada', ...ESTATUS_ABIERTOS_TALLER, 'Entregado', 'No Show', 'Cancelada'];
    const confOpts = ['Pendiente', 'Enviado', 'Confirmada', 'Cancelada'];
    const pagoOpts = ['Efectivo', 'Tarjeta', 'Transferencia', 'Garantía'];

    let paqSel = cita.paqueteServicioId || obtenerPaqueteDefault(marcaIni) || 'paquete2';

    abrirHoja({
        titulo: '✏️ Editar Datos de Cita',
        subtitulo: `${cita.numeroOrden || 'Cita'} · Solo Líder`,
        bodyHTML: `
            <form id="mEditCitaForm" class="m-stack">
                <div class="m-field">
                    <label for="ecCliente">Nombre Completo del Cliente *</label>
                    <input type="text" id="ecCliente" class="m-input" value="${escapeHTML(cita.nombreCliente || '')}" required>
                </div>

                <div class="m-grid-2">
                    <div class="m-field">
                        <label for="ecTel">WhatsApp (10 dígitos)</label>
                        <input type="tel" id="ecTel" class="m-input" inputmode="numeric" maxlength="10" value="${escapeHTML(sanitizarTelefono(cita.telefono || ''))}">
                    </div>
                    <div class="m-field">
                        <label for="ecPago">Método de Pago</label>
                        <select id="ecPago" class="m-select">
                            ${pagoOpts.map(p => `<option value="${p}" ${(cita.metodoPago || 'Efectivo') === p ? 'selected' : ''}>${p}</option>`).join('')}
                        </select>
                    </div>
                </div>

                <div class="m-grid-2">
                    <div class="m-field">
                        <label for="ecMarca">Marca *</label>
                        <select id="ecMarca" class="m-select" required>
                            <option value="GAC" ${marcaIni === 'GAC' ? 'selected' : ''}>GAC Motor</option>
                            <option value="GWM" ${marcaIni === 'GWM' ? 'selected' : ''}>GWM</option>
                        </select>
                    </div>
                    <div class="m-field">
                        <label for="ecModelo">Modelo *</label>
                        <select id="ecModelo" class="m-select" required></select>
                    </div>
                </div>

                <div class="m-grid-2">
                    <div class="m-field">
                        <label for="ecPlacas">Placas</label>
                        <input type="text" id="ecPlacas" class="m-input" style="text-transform:uppercase;" value="${escapeHTML(cita.placas || '')}" placeholder="S/P">
                    </div>
                    <div class="m-field">
                        <label for="ecOrden">No. Orden (Opcional)</label>
                        <input type="text" id="ecOrden" class="m-input" style="text-transform:uppercase;" value="${escapeHTML(cita.numeroOrden || '')}" placeholder="Sin OS">
                    </div>
                </div>

                <div class="m-field">
                    <label for="ecVin" style="display:flex; justify-content:space-between;">
                        <span>VIN (17 caracteres)</span>
                        <span id="ecVinCnt">${(cita.vin || '').length}/17</span>
                    </label>
                    <input type="text" id="ecVin" class="m-input" maxlength="17" style="text-transform:uppercase;" value="${escapeHTML(cita.vin || '')}">
                </div>

                <div class="m-grid-2">
                    <div class="m-field">
                        <label for="ecFecha">Fecha (Lun–Sáb) *</label>
                        <input type="date" id="ecFecha" class="m-input" value="${escapeHTML(cita.fecha || hoyISO())}" required>
                    </div>
                    <div class="m-field">
                        <label for="ecHora">Hora (c/30 min) *</label>
                        <select id="ecHora" class="m-select" required></select>
                    </div>
                </div>

                <div class="m-field">
                    <label>Tipo de Servicio</label>
                    <div class="m-check-grid">
                        <label class="m-check-tile"><input type="checkbox" id="ecMant" ${tieneMant ? 'checked' : ''}> 🟢 Mant.</label>
                        <label class="m-check-tile"><input type="checkbox" id="ecRep" ${tieneRep ? 'checked' : ''}> 🟡 Rep.</label>
                        <label class="m-check-tile"><input type="checkbox" id="ecDiag" ${tieneDiag ? 'checked' : ''}> 🔴 Diag.</label>
                        <label class="m-check-tile"><input type="checkbox" id="ecGar" ${tieneGar ? 'checked' : ''}> 🛡️ Garantía</label>
                    </div>
                </div>

                <div class="m-field ${tieneMant ? '' : 'oculto'}" id="ecBoxKm">
                    <label for="ecKm">Kilometraje del Servicio</label>
                    <select id="ecKm" class="m-select"></select>
                </div>

                <div class="m-field oculto" id="ecBoxPaq">
                    <label>Paquete de Servicio GAC</label>
                    <div class="m-pkg-grid" id="ecPkgGrid"></div>
                </div>

                <div class="m-field">
                    <label for="ecDetalle">Detalle del Servicio</label>
                    <textarea id="ecDetalle" class="m-textarea" style="min-height:68px;">${escapeHTML(cita.detalle || '')}</textarea>
                </div>

                <div class="m-grid-2">
                    <div class="m-field">
                        <label for="ecPrecio">Precio Estimado (MXN)</label>
                        <input type="number" id="ecPrecio" class="m-input" inputmode="decimal" step="0.01" min="0" value="${Number(cita.precioServicio) || 0}">
                    </div>
                    <div class="m-field">
                        <label for="ecConf">Confirmación 3 PM</label>
                        <select id="ecConf" class="m-select">
                            ${confOpts.map(st => `<option value="${st}" ${(cita.confirmacionStatus || 'Pendiente') === st ? 'selected' : ''}>${st}</option>`).join('')}
                        </select>
                    </div>
                </div>

                <div class="m-grid-2">
                    <div class="m-field">
                        <label for="ecEstatus">Estatus</label>
                        <select id="ecEstatus" class="m-select">
                            ${estatusOpts.map(st => `<option value="${st}" ${(cita.status || 'Agendada') === st ? 'selected' : ''}>${st}</option>`).join('')}
                        </select>
                    </div>
                    <div class="m-field">
                        <label for="ecAsesor">Asesor</label>
                        <select id="ecAsesor" class="m-select">
                            <option value="">Sin asignar</option>
                            ${asesores.map(a => `<option value="${escapeHTML(a.nombre)}" ${cita.asesorNombre === a.nombre ? 'selected' : ''}>${escapeHTML(a.nombre)}</option>`).join('')}
                            ${cita.asesorNombre && !asesores.some(a => a.nombre === cita.asesorNombre) ? `<option value="${escapeHTML(cita.asesorNombre)}" selected>${escapeHTML(cita.asesorNombre)}</option>` : ''}
                        </select>
                    </div>
                </div>

                <div class="m-field">
                    <label for="ecTecnico">Técnico Asignado</label>
                    <select id="ecTecnico" class="m-select">
                        <option value="">Libre (Cualquier bahía)</option>
                        ${tecnicos.map(t => `<option value="${escapeHTML(t.nombre)}" ${cita.tecnicoNombre === t.nombre ? 'selected' : ''}>${escapeHTML(t.nombre)} (${escapeHTML(t.bahia || 'Bahía 1')})</option>`).join('')}
                        ${cita.tecnicoNombre && !tecnicos.some(t => t.nombre === cita.tecnicoNombre) ? `<option value="${escapeHTML(cita.tecnicoNombre)}" selected>${escapeHTML(cita.tecnicoNombre)}</option>` : ''}
                    </select>
                </div>

                <button type="submit" id="ecBtnGuardar" class="m-btn m-btn-dark m-btn-lg m-btn-full">💾 Guardar Cambios de la Cita</button>
            </form>
        `,
        onMount: (body) => {
            const selMarca = body.querySelector('#ecMarca');
            const selMod = body.querySelector('#ecModelo');
            const selKm = body.querySelector('#ecKm');
            const inpFecha = body.querySelector('#ecFecha');
            const selHora = body.querySelector('#ecHora');
            const chkM = body.querySelector('#ecMant');
            const chkR = body.querySelector('#ecRep');
            const chkD = body.querySelector('#ecDiag');
            const chkG = body.querySelector('#ecGar');
            const boxKm = body.querySelector('#ecBoxKm');
            const boxPaq = body.querySelector('#ecBoxPaq');
            const pkgGrid = body.querySelector('#ecPkgGrid');
            const inpPrecio = body.querySelector('#ecPrecio');
            const txtDet = body.querySelector('#ecDetalle');
            const inpVin = body.querySelector('#ecVin');
            const lblVin = body.querySelector('#ecVinCnt');
            const inpTel = body.querySelector('#ecTel');

            const poblarModelos = (m, modDeseado = '') => {
                const cat = catalogoServicios[m] || catalogoServicios.GAC;
                const mods = [...cat.modelos];
                if (modDeseado && !mods.includes(modDeseado)) mods.unshift(modDeseado);
                selMod.innerHTML = '<option value="">Seleccione modelo...</option>' +
                    mods.map(x => `<option value="${escapeHTML(x)}" ${x === modDeseado ? 'selected' : ''}>${escapeHTML(x)}</option>`).join('');
            };

            const poblarKms = (m, mod, kmDeseado = '') => {
                const lista = obtenerKmsModelo(m, mod);
                selKm.innerHTML = '<option value="">Seleccione kilometraje...</option>' +
                    lista.map(k => `<option value="${k.km}" ${String(k.km) === String(kmDeseado) ? 'selected' : ''}>${escapeHTML(k.etiqueta)}</option>`).join('');
            };

            const poblarHoras = (fStr, horaDeseada = '') => {
                const slots = horariosParaFecha(fStr);
                if (!slots.length) {
                    selHora.innerHTML = '<option value="">Domingo cerrado</option>';
                    return;
                }
                const ocupadas = mapaHorasOcupadasEdit(state.citas, fStr, cita.id);
                const opts = [];
                if (horaDeseada && !slots.includes(horaDeseada)) {
                    opts.push(`<option value="${escapeHTML(horaDeseada)}" selected>${escapeHTML(horaDeseada)} — Actual</option>`);
                }
                slots.forEach(h => {
                    const marcaOcu = ocupadas.get(h);
                    const sel = h === horaDeseada ? 'selected' : '';
                    const dis = marcaOcu && !sel ? 'disabled' : '';
                    const tag = sel ? ' — Actual' : (marcaOcu ? ` — Ocupada (${marcaOcu})` : ' — Disponible');
                    opts.push(`<option value="${h}" ${sel} ${dis}>${h}${tag}</option>`);
                });
                selHora.innerHTML = opts.join('');
            };

            const actualizarPaquetesYPrecio = (autoActualizarPrecio = false) => {
                const isM = chkM.checked;
                const marca = selMarca.value;
                const modelo = selMod.value;
                const km = Number(selKm.value) || 0;
                const paquetes = obtenerPaquetesMarca(marca);

                boxKm.classList.toggle('oculto', !isM);
                const preciosObj = (isM && modelo && km) ? obtenerPreciosServicio(marca, modelo, km) : null;
                const mostrarPaq = isM && paquetes.length > 1 && preciosObj && preciosObj.paquete1 != null && preciosObj.paquete2 != null;
                boxPaq.classList.toggle('oculto', !mostrarPaq);

                if (mostrarPaq) {
                    if (!paquetes.some(pq => pq.id === paqSel)) {
                        paqSel = obtenerPaqueteDefault(marca) || 'paquete2';
                    }
                    pkgGrid.innerHTML = paquetes.map(pq => {
                        const act = pq.id === paqSel;
                        const val = Number(preciosObj[pq.id]) || 0;
                        return `<button type="button" class="m-pkg-card ${act ? 'activa' : ''}" data-epkg="${pq.id}">
                            <span class="pkg-top"><span>${escapeHTML(pq.nombre)}</span><span>${act ? '✓' : ''}</span></span>
                            <span class="pkg-price">${mxnFormat.format(val)}</span>
                        </button>`;
                    }).join('');
                } else {
                    pkgGrid.innerHTML = '';
                }

                if (autoActualizarPrecio && isM && modelo && km) {
                    const nuevoP = obtenerPrecioServicio(marca, modelo, km, paqSel);
                    if (nuevoP > 0) inpPrecio.value = nuevoP;
                    const paqNom = mostrarPaq ? nombrePaqueteServicio(marca, paqSel) : '';
                    const prefMant = paqNom ? `Mant. ${km.toLocaleString()} km · ${paqNom}` : `Mant. ${km.toLocaleString()} km`;
                    const partes = (txtDet.value || '').split('|').map(s => s.trim()).filter(Boolean);
                    const resto = partes.filter(s => !/^Mant\.\s/i.test(s));
                    txtDet.value = [prefMant, ...resto].join(' | ');
                }
            };

            poblarModelos(marcaIni, cita.modelo || '');
            poblarKms(marcaIni, cita.modelo || '', cita.kmServicio || '');
            poblarHoras(cita.fecha || hoyISO(), cita.hora || '');
            actualizarPaquetesYPrecio(false);

            selMarca.addEventListener('change', () => {
                paqSel = obtenerPaqueteDefault(selMarca.value) || 'paquete2';
                poblarModelos(selMarca.value, '');
                poblarKms(selMarca.value, '', '');
                actualizarPaquetesYPrecio(false);
            });
            selMod.addEventListener('change', () => {
                poblarKms(selMarca.value, selMod.value, selKm.value);
                actualizarPaquetesYPrecio(true);
            });
            selKm.addEventListener('change', () => actualizarPaquetesYPrecio(true));
            chkM.addEventListener('change', () => actualizarPaquetesYPrecio(true));
            pkgGrid.addEventListener('click', (ev) => {
                const btn = ev.target.closest('[data-epkg]');
                if (!btn) return;
                paqSel = btn.dataset.epkg;
                actualizarPaquetesYPrecio(true);
            });
            inpFecha.addEventListener('change', () => poblarHoras(inpFecha.value, inpFecha.value === cita.fecha ? (cita.hora || '') : ''));

            inpVin.addEventListener('input', () => {
                const v = inpVin.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 17);
                inpVin.value = v;
                lblVin.textContent = `${v.length}/17`;
                lblVin.style.color = v.length === 17 ? 'var(--ok)' : 'var(--muted)';
            });
            inpTel.addEventListener('input', () => { inpTel.value = sanitizarTelefono(inpTel.value); });

            body.querySelector('#mEditCitaForm').addEventListener('submit', async (e) => {
                e.preventDefault();
                const fechaN = inpFecha.value;
                const dt = parseISOFecha(fechaN);
                if (!dt || dt.getDay() === 0) {
                    mostrarToast('Domingos cerrado. Selecciona Lunes a Sábado.', 'err');
                    return;
                }
                const horaN = selHora.value;
                if (!horaN) {
                    mostrarToast('Selecciona una hora disponible', 'err');
                    return;
                }

                const btn = body.querySelector('#ecBtnGuardar');
                btn.disabled = true;
                btn.textContent = 'Guardando...';

                const marcaN = selMarca.value;
                const modeloN = selMod.value;
                const kmN = chkM.checked ? (Number(selKm.value) || 0) : 0;
                const tienePaq = chkM.checked && obtenerPaquetesMarca(marcaN).length > 1 && kmN > 0;
                const paqIdN = tienePaq ? paqSel : '';
                const paqNomN = paqIdN ? nombrePaqueteServicio(marcaN, paqIdN) : '';
                const nuevasEtq = [];
                if (chkM.checked) nuevasEtq.push('🟢');
                if (chkR.checked) nuevasEtq.push('🟡');
                if (chkD.checked) nuevasEtq.push('🔴');

                const nuevoSt = body.querySelector('#ecEstatus').value;
                const bit = Array.isArray(cita.bitacora) ? [...cita.bitacora] : [];
                bit.push({
                    autor: state.usuario || 'Líder',
                    fechaHora: new Date().toLocaleString('es-MX'),
                    texto: 'Datos de cita modificados por Líder'
                });

                const patch = {
                    ...construirPatchCambioEstatus(cita, nuevoSt),
                    nombreCliente: body.querySelector('#ecCliente').value.trim(),
                    telefono: sanitizarTelefono(inpTel.value),
                    metodoPago: body.querySelector('#ecPago').value,
                    marca: marcaN,
                    modelo: modeloN,
                    placas: body.querySelector('#ecPlacas').value.toUpperCase().trim(),
                    numeroOrden: body.querySelector('#ecOrden').value.toUpperCase().trim(),
                    vin: inpVin.value.toUpperCase().trim(),
                    fecha: fechaN,
                    hora: horaN,
                    kmServicio: kmN,
                    paqueteServicioId: paqIdN,
                    paqueteServicio: paqNomN,
                    etiquetas: nuevasEtq,
                    esGarantia: chkG.checked,
                    detalle: txtDet.value.trim(),
                    precioServicio: Math.max(0, Number(inpPrecio.value) || 0),
                    costoExtra: chkR.checked || chkD.checked,
                    confirmacionStatus: body.querySelector('#ecConf').value,
                    asesorNombre: body.querySelector('#ecAsesor').value,
                    tecnicoNombre: body.querySelector('#ecTecnico').value,
                    bitacora: bit,
                    editadoPorLiderAt: new Date().toISOString()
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
                    mostrarToast('✓ Datos de cita actualizados por Líder', 'ok');
                    if (typeof onSaved === 'function') onSaved({ ...cita, ...patch });
                } catch (err) {
                    console.error(err);
                    mostrarToast('Error al guardar cambios en Firebase', 'err');
                    btn.disabled = false;
                    btn.textContent = '💾 Guardar Cambios de la Cita';
                }
            });
        }
    });
}
