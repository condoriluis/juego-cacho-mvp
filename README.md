# Cacho Alalay

El juego de dados boliviano: contra bots, varios en el mismo celular o en línea por salas (hasta 6 jugadores).

- **`frontend/`**: Next.js, React y Tailwind. Se despliega en Vercel.
- **`backend/`**: Express y Socket.IO. Necesita un servidor con proceso permanente (no funciona en Vercel).

El modo contra bots y el de un solo celular corren en el navegador y no usan el backend.

## Reglas implementadas

- Dos tiros por turno. Tras el primero se anota **de mano** o se guardan dados y se lanza el resto.
- Tras el segundo tiro es obligatorio **voltear** un dado a su cara opuesta, y opcional voltear otro (**de huevo**).
- Si la grande sale al segundo tiro, no hace falta voltear.
- Taquilla en forma de tres en raya, con la grande y la dormida debajo:

| Balas (1) | Escalera 25 / 20 | Cuadras (4) |
|---|---|---|
| **Tontos (2)** | **Full 35 / 30** | **Quinas (5)** |
| **Tricas (3)** | **Póker 45 / 40** | **Senas (6)** |

- Escaleras: 1-2-3-4-5 y 2-3-4-5-6. Grande: 50.
- **Dormida**: cinco iguales al primer tiro ganan la partida. Se puede desactivar.
- **Alalay**: gana la partida quien tiene la grande y además la panza de oro (escalera, full y póker de mano) o póker en los seis números. Se puede desactivar.
- Solo se puede tachar una casilla si, tras los volteos, ninguna libre suma puntos.

No existe un reglamento único: cambia según la ciudad y el torneo. Referencias: [Wikipedia](https://es.wikipedia.org/wiki/Cacho_Alalay), [Reglamento de Cacho](https://es.scribd.com/document/516238873/Reglamento-de-Cacho).

### En línea

- Todos ven en vivo el vaso y los dados que guarda quien juega; fuera de turno, el vaso y los dados están bloqueados.
- Contador por turno de 30, 45 (por defecto) o 60 segundos, o sin límite. Lo controla el servidor; si se agota, el turno se completa solo.

### Por parejas

- 4 o 6 jugadores, una taquilla por pareja y dos intentos por turno, uno por compañero.
- El primero anota o deja su jugada **sobre**. Si la dejó sobre, el segundo anota esa o la suya; si ya anotó, el segundo puede anotar otra o pasar.
- Solo se tacha si ninguno de los dos logra anotar. Serie al mejor de tres partidos.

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
| `ROOM_SECRET` | backend | Clave para restaurar partidas tras un reinicio (opcional en Render) |
| `PORT` | backend | Puerto (por defecto 5000) |

## Motor y tests

Las reglas viven en `backend/engine.js`, con una copia idéntica en `frontend/lib/engine.js`. Tras editarlo:

```bash
cd backend && npm run sync-engine && npm test
```

## Despliegue

Frontend y backend comparten la versión del protocolo: publica primero el backend y luego el frontend. Con un backend antiguo, el modo en línea avisa que falta actualizarlo y los demás modos siguen funcionando.

Las salas viven en la memoria del backend, sin base de datos. Cada navegador guarda una copia de su partida firmada por el servidor; si este se reinicia, la sala se restaura cuando vuelve un jugador (hasta 7 días después). La firma necesita una clave estable: en Render se usa `RENDER_SERVICE_ID` automáticamente y en otros servidores hay que definir `ROOM_SECRET`.
