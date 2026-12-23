# DMS-GAC — App Móvil Postventa (iPhone & Android PWA)

Aplicación móvil dedicada para la operación diaria de Postventa (**GAC Motor & GWM Coatzacoalcos**), sincronizada en tiempo real con la misma nube Firebase (`gac-motor-f5ab1`) que [`GAC_DASHBOARD`](https://github.com/jefeindicadoresgc-hash/GAC_DASHBOARD).

## Características principales
- **Instalable en iPhone y Android (PWA):** incluye guía paso a paso al primer ingreso y botón de instalación directa en Android.
- **Resiliente a datos celulares y mala señal:** Service Worker + caché local persistente de Firestore para seguir consultando y capturando en taller aunque baje la señal.
- **Perfiles personalizados por celular:**
  - **Líder (`LIDER`, `MAIN`, `0520`):** pulso en vivo, radar de alertas, bahías activas, reasignación de técnicos, edición de estatus/personal y acceso 1 toque a cualquier módulo.
  - **Citas BDC (`CITAS`, `CITASGAC`, `CITASGWM`):** agenda, Pre-picking, rescate No Show y Pieza Llegó.
  - **Asesor (`ASESOR` o clave personal):** recepción en piso, órdenes con filtro *Mis Órdenes / Todo*, alta Sin Cita, bitácora por voz y entrega.
  - **Refacciones (`REF`, `REFACCIONES`):** validación Pre-picking, presupuestos, pedido a planta, Pieza Llegó y Ventas Perdidas.
  - **Técnico (`TECNICO` o clave personal):** bahía táctil con botones grandes, validación VIN, cronómetro en vivo, pausas con motivo y checklist condicional.
