# Cacho Alalay

El juego de dados boliviano: contra bots, varios en el mismo celular o en línea por salas (hasta 6 jugadores).

- **`frontend/`**: Next.js, React y Tailwind. Se despliega en Vercel.
- **`backend/`**: Express y Socket.IO. Necesita un servidor con proceso permanente (no funciona en Vercel).

El modo contra bots y el de un solo celular corren en el navegador y no usan el backend.

## Reglas implementadas

- Dos tiros por turno. Tras el primero se anota **de mano** o se guardan dados y se lanza el resto.
- Tras el segundo tiro es obligatorio **voltear** un dado a su cara opuesta, y opcional voltear otro (**de huevo**).
- Relanzar los cinco dados cuenta como de mano; en ese caso voltear es opcional.
- Taquilla en forma de tres en raya, con dos casillas de grande debajo:

| Balas (1) | Escalera 25 / 20 | Cuadras (4) |
|---|---|---|
| **Tontos (2)** | **Full 35 / 30** | **Quinas (5)** |
| **Trenes (3)** | **Póker 45 / 40** | **Senas (6)** |

- Escaleras: 1-2-3-4-5, 2-3-4-5-6 y 3-4-5-6-1. Grande: 50.
- **Dormida** (grande de mano) y **panza de oro** (escalera, full y póker de mano, más una grande) ganan la partida. Ambas se pueden desactivar.

No existe un reglamento único: cambia según la ciudad y el torneo. Referencias: [Wikipedia](https://es.wikipedia.org/wiki/Cacho_Alalay), [Reglamento de Cacho](https://es.scribd.com/document/516238873/Reglamento-de-Cacho).

## Desarrollo

Requiere Node 20.9 o superior. En dos terminales:

```bash
cd backend && npm install && npm run dev
```

```bash
cd frontend && npm install && npm run dev
```

Abre http://localhost:3000.

| Variable | Dónde | Uso |
|---|---|---|
| `NEXT_PUBLIC_WS_URL` | frontend | URL del backend (por defecto `http://localhost:5000`) |
| `FRONTEND_URL` | backend | Orígenes permitidos, separados por comas |
| `PORT` | backend | Puerto (por defecto 5000) |

## Motor y tests

Las reglas viven en `backend/engine.js`, con una copia idéntica en `frontend/lib/engine.js`. Tras editarlo:

```bash
cd backend && npm run sync-engine && npm test
```

## Despliegue

Frontend y backend comparten la versión del protocolo: publica primero el backend y luego el frontend. Con un backend antiguo, el modo en línea avisa que falta actualizarlo y los demás modos siguen funcionando.

Las salas se guardan en memoria: reiniciar el backend termina las partidas en curso.
