// ==========================================
// SERVICIO DE GENERACIÓN DE PDF (Media Carta)
// ==========================================
export async function generarPDFResultados(cita, tecnicoData) {
    const pdfContenedor = document.createElement('div');
    // Forzamos el ancho y evitamos el desbordamiento que causa la hoja extra
    pdfContenedor.style.width = '480px'; 
    pdfContenedor.style.padding = '20px';
    pdfContenedor.style.background = 'white';
    pdfContenedor.style.fontFamily = "'Inter', 'Helvetica Neue', Helvetica, Arial, sans-serif";
    pdfContenedor.style.color = '#1e293b';
    pdfContenedor.style.boxSizing = 'border-box';
    pdfContenedor.style.overflow = 'hidden'; 

    const opcionesFecha = { year: 'numeric', month: 'long', day: 'numeric' };
    const fechaImpresion = new Date().toLocaleDateString('es-MX', opcionesFecha);

    let tablaMultipuntos = '';
    if (tecnicoData && tecnicoData.puntos && tecnicoData.puntos.length > 0) {
        tablaMultipuntos = `
            <div style="margin-top: 15px; border-top: 2px solid #e2e8f0; padding-top: 10px;">
                <h3 style="color:#0f172a; font-size:11px; text-transform:uppercase; letter-spacing:1px; margin-bottom:8px;">Inspección de Puntos de Seguridad</h3>
                <table style="width:100%; border-collapse:collapse; font-size:9px;">
                    <tr style="background:#f8fafc; color:#64748b; text-align:left; border-bottom:1px solid #cbd5e1;">
                        <th style="padding:6px 4px; width:30%;">Sistema</th>
                        <th style="padding:6px 4px; width:50%;">Elemento</th>
                        <th style="padding:6px 4px; width:20%; text-align:right;">Estado</th>
                    </tr>
        `;
        tecnicoData.puntos.forEach(p => {
            let color = p.estado === 'Verde' ? '#10b981' : p.estado === 'Amarillo' ? '#f59e0b' : p.estado === 'Rojo' ? '#ef4444' : '#94a3b8';
            let texto = p.estado === 'Verde' ? 'Óptimo' : p.estado === 'Amarillo' ? 'Atención' : p.estado === 'Rojo' ? 'Urgente' : 'N/A';
            let dot = `<span style="display:inline-block; width:8px; height:8px; border-radius:50%; background-color:${color}; margin-right:4px;"></span>`;
            
            tablaMultipuntos += `
                <tr style="border-bottom:1px solid #f1f5f9;">
                    <td style="padding:6px 4px; color:#64748b;">${p.cat}</td>
                    <td style="padding:6px 4px; font-weight:600;">${p.nombre}</td>
                    <td style="padding:6px 4px; color:#0f172a; font-weight:700; text-align:right;">${dot}${texto}</td>
                </tr>
            `;
        });
        tablaMultipuntos += `</table></div>`;

        if (tecnicoData.llantas || tecnicoData.frenos) {
            tablaMultipuntos += `
                <div style="display:flex; gap:10px; margin-top:15px; font-size:9px;">
                    <div style="flex:1; background:#f8fafc; padding:10px; border-radius:6px; border:1px solid #e2e8f0;">
                        <strong style="color:#0f172a; display:block; margin-bottom:5px; font-size:10px;">PRESIÓN LLANTAS (PSI)</strong>
                        <div style="display:flex; justify-content:space-between; margin-bottom:4px;"><span>Del. Izq: <b>${tecnicoData.llantas.di || '-'}</b></span> <span>Del. Der: <b>${tecnicoData.llantas.dd || '-'}</b></span></div>
                        <div style="display:flex; justify-content:space-between;"><span>Tra. Izq: <b>${tecnicoData.llantas.ti || '-'}</b></span> <span>Tra. Der: <b>${tecnicoData.llantas.td || '-'}</b></span></div>
                    </div>
                    <div style="flex:1; background:#f8fafc; padding:10px; border-radius:6px; border:1px solid #e2e8f0;">
                        <strong style="color:#0f172a; display:block; margin-bottom:5px; font-size:10px;">DESGASTE FRENOS (mm)</strong>
                        <div style="display:flex; justify-content:space-between; margin-bottom:4px;"><span>Del. Izq: <b>${tecnicoData.frenos.di || '-'}</b></span> <span>Del. Der: <b>${tecnicoData.frenos.dd || '-'}</b></span></div>
                        <div style="display:flex; justify-content:space-between;"><span>Tra. Izq: <b>${tecnicoData.frenos.ti || '-'}</b></span> <span>Tra. Der: <b>${tecnicoData.frenos.td || '-'}</b></span></div>
                    </div>
                </div>
            `;
        }
    }

    let detalleLimpio = cita.detalle ? cita.detalle.replace(/[🟢🟡🔴]/g, '').trim() : 'Sin descripción';

    pdfContenedor.innerHTML = `
        <div style="text-align:center; margin-bottom:15px;">
            <h1 style="margin:0; color:#0f172a; font-size:18px; letter-spacing:2px; text-transform:uppercase;">REPORTE DE SERVICIO</h1>
            <p style="margin:2px 0 0; font-size:10px; color:#64748b; letter-spacing:1px;">${cita.marca} COATZACOALCOS</p>
        </div>
        
        <div style="display:flex; justify-content:space-between; align-items:flex-end; border-bottom:2px solid #0f172a; padding-bottom:8px; margin-bottom:12px;">
            <div>
                <p style="margin:0; color:#64748b; font-size:8px; text-transform:uppercase;">Cliente</p>
                <p style="margin:0; font-weight:700; color:#0f172a; font-size:11px;">${cita.nombreCliente}</p>
            </div>
            <div style="text-align:right;">
                <p style="margin:0; color:#64748b; font-size:8px; text-transform:uppercase;">Fecha</p>
                <p style="margin:0; font-weight:600; color:#0f172a; font-size:10px;">${fechaImpresion}</p>
            </div>
        </div>

        <div style="background:#f1f5f9; padding:10px; border-radius:6px; display:flex; justify-content:space-between; font-size:9px; margin-bottom:15px; border:1px solid #e2e8f0;">
            <div style="width:33%;">
                <span style="color:#64748b; display:block; font-size:7px; text-transform:uppercase;">Vehículo</span>
                <strong style="color:#0f172a; font-size:10px;">${cita.modelo}</strong>
            </div>
            <div style="width:33%; text-align:center;">
                <span style="color:#64748b; display:block; font-size:7px; text-transform:uppercase;">Placas</span>
                <strong style="color:#0f172a; font-size:10px;">${cita.placas || 'S/P'}</strong>
            </div>
            <div style="width:33%; text-align:right;">
                <span style="color:#64748b; display:block; font-size:7px; text-transform:uppercase;">VIN</span>
                <strong style="color:#0f172a; font-family:monospace; font-size:10px;">${cita.vin}</strong>
            </div>
        </div>
        
        <div style="margin-bottom:10px; font-size:9px;">
            <strong style="color:#64748b;">Detalle de Ingreso:</strong> <span style="color:#0f172a; font-weight:600;">${detalleLimpio}</span>
        </div>

        ${tablaMultipuntos}

        <div style="margin-top:15px; border-top:1px solid #e2e8f0; padding-top:10px;">
            <h3 style="color:#0f172a; font-size:10px; text-transform:uppercase; margin-bottom:5px;">Comentarios del Taller</h3>
            <p style="font-size:10px; line-height:1.4; color:#475569; background:#f8fafc; padding:10px; border-radius:4px; border:1px dashed #cbd5e1;">
                ${tecnicoData ? (tecnicoData.comentarios || 'Sin observaciones.') : 'Servicio concluido.'}
            </p>
        </div>
        
        <div style="text-align:center; margin-top:20px; font-size:7px; color:#94a3b8; border-top:1px solid #f1f5f9; padding-top:10px;">
            Este documento es un reporte de inspección visual de cortesía y no constituye una factura.<br>Gracias por su preferencia.
        </div>
    `;

    document.body.appendChild(pdfContenedor);
    await html2pdf().set({
        margin: [0.2, 0.2, 0, 0.2], // [top, left, bottom, right] Reducido margen inferior
        filename: `Reporte_${cita.placas || cita.nombreCliente}.pdf`,
        image: { type: 'jpeg', quality: 1 },
        pagebreak: { mode: 'avoid-all' }, // Forzamos a no cortar en múltiples hojas si es posible
        html2canvas: { scale: 2, useCORS: true },
        jsPDF: { unit: 'in', format: [5.5, 8.5], orientation: 'portrait' } 
    }).from(pdfContenedor).save();

    document.body.removeChild(pdfContenedor);
}