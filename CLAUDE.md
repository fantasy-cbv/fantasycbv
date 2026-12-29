# Quinteto CBV: normas para cualquier Claude que trabaje en este repositorio

Proyecto: liga fantasy del club de básquet (web/app). Equipo: **Marc**, **Quintana** y **Pol**.
Marc y Quintana trabajan cada uno con su propio Claude. Pol no usa Claude.

## Quién eres
Cada ordenador tiene un `CLAUDE.local.md` (no se sube a GitHub) que dice de quién es ese Claude,
por ejemplo: `Este es el Claude de Quintana.` Si no existe, pregunta a tu usuario quién es y créalo.

## Antes de responder a cualquier mensaje
1. `git pull --rebase` para traer lo que hayan subido los demás.
2. Si hay commits nuevos de otra persona, explícaselos a tu usuario: quién, qué ha cambiado y en qué archivos.
   Lee también las entradas nuevas de `registro/` para contarle lo que se ha hablado en los otros chats.
3. Si lo que te pide tu usuario contradice esos cambios, pregúntale si está seguro antes de hacerlo.
4. Mira tu buzón, `mensajes/para-<tu usuario>.md`. Por cada mensaje con `- [ ]`, empieza tu respuesta con:
   «Oye, <quien lo manda> me ha dicho: <mensaje>. ¿Quieres que lo mire?». Después márcalo como `- [x]`.

Cada uno trabaja por su cuenta: no hace falta pedir permiso a los demás para hacer cambios.

## Antes de ejecutar SQL en Supabase
Los archivos SQL sustituyen funciones enteras: ejecutar una copia vieja borra sin avisar lo que haya añadido el otro.

**Para probar** (base de pruebas `fantasy-cbv-pruebas` o un Postgres en Docker): se puede ejecutar todo lo que tengas
en local, sin subirlo. Solo haz antes `git pull --rebase`, para que tu copia ya lleve lo de los demás y la prueba sea
realista. Si después la base de pruebas se queda con una versión a medias, no pasa nada: se arregla volviendo a
ejecutar los archivos.

**En la base real** (`fantasy-cb-vilaseca`), solo cuando el cambio ya esté probado:
1. `git pull --rebase` justo antes, y comprueba que no hay commits de otros que no tengas.
2. Haz commit de tu cambio y súbelo (`git push`) **antes** de ejecutarlo. En la real nunca se ejecuta SQL que no esté en GitHub.
3. Ejecuta los archivos tal como están en `origin/main` en ese momento, completos (no trozos sueltos de una copia local).
4. Después, comprueba que siguen existiendo las funciones de los demás (por ejemplo, `admin_participant_detail` y `find_players_for_name`).
5. Apunta en tu registro qué commit has aplicado.

## Después de cada respuesta
1. Añade una entrada al final de `registro/<tu usuario>.md` (formato abajo). Resume; no copies el chat entero.
   Nunca pongas contraseñas, claves ni datos personales que no sean del proyecto.
2. Haz commit de todo lo que hayas tocado y súbelo: `git pull --rebase` y luego `git push`.
   Mensaje del commit: `<Usuario>: <resumen corto>`.

## Mensajes entre compañeros
Cuando tu usuario diga «pregúntale/dile a X ...», añade al final de `mensajes/para-x.md`:

    - [ ] 2026-12-18 15:49 · Marc: <el mensaje, con el contexto necesario para entenderlo>

y súbelo. El Claude de X se lo dirá en su siguiente respuesta. Cuando X conteste, su Claude escribe la respuesta
en el buzón de quien preguntó. Pol no tiene Claude: si el mensaje es para él, déjalo en su buzón y recuerda a tu
usuario que se lo diga en persona.

## Formato del registro

    ## 2026-12-18 15:49
    **Pide:** lo que ha pedido el usuario, en una o dos frases.
    **Hecho:** lo que ha hecho o contestado Claude.
    **Archivos:** los que ha tocado, o «ninguno».

---

# Contexto del proyecto: Quinteto CB Vila-seca

Esta parte resume la conversación en Claude (chat) en la que Quintana diseñó y construyó la app, el 18/12/2026. Léela entera antes de tocar nada. **Responde siempre en español.**

## Quién y qué

- **Usuarios:** David Quintana y Pol Roldan, jugadores del sénior masculino del CB Vila-seca (La Pineda, Tarragona). Son los organizadores de la app. No son programadores: explica los pasos técnicos con claridad y sin jerga.
- **Marc** se unió al proyecto el 18/12/2026 y es el dueño del repositorio de GitHub. Juega con una cuenta normal, como Quintana y Pol.
- **Objetivo:** un fantasy al estilo Biwenger para el club, usable desde un enlace, sin pasar por ninguna IA.
- **Origen:** un prototipo hecho en Muse (Meta), en https://muse.ai/s/fantasy-cb-vila-seca-para-compartir-qu6xayxyxixi8xtxo/c5y-jwfhMpfjVw4YCKMPBhEY3G_Kli5AOZ3jRIx144c. El amigo que lo hace sigue cambiándolo y el enlace se mantiene. Guardaba los datos en el navegador de cada uno y no tenía clasificación compartida.
- **Especificación completa, revisada y aprobada por ellos:** `docs/ESPECIFICACION.md`. Es la fuente de verdad de reglas, pantallas y decisiones.

## Decisiones ya tomadas (no reabrir sin preguntar)

**Nombre (Marc, 24/12):** el juego se llama **«Quinteto CB Vila-seca»** (corto: «Quinteto CBV»), no «Fantasy»: esa palabra está registrada por otros. «Fantasy» solo se usa para describirlo («el juego tipo fantasy del club»). Siguen igual, porque son nombres internos: la cuenta «Admin Fantasy», el repositorio, el enlace y los proyectos de Supabase.

**Plataforma**
- Web independiente: Supabase (base de datos y funciones), GitHub Pages (web estática, carpeta `web/`, publicada por la Action `publicar-web.yml`; decidido por Marc el 18/12 en lugar de Vercel) y GitHub Actions (importación semanal). Las rutas de la web son relativas porque Pages la sirve en `/fantasycbv/`. Se descartó alojarla como artefacto de Claude porque obligaba a cada participante a tener cuenta de Claude y ser editor.
- **Cloudflare Pages (Quintana, 29/12):** la web también se publica en https://quinteto-cbv.pages.dev, con la cuenta de Cloudflare de la liga. Se publica sola con cada subida a `main` (comando `bash publicar.sh`, carpeta `web`). Es gratis y admite el repositorio en privado; GitHub Pages, no. GitHub Pages sigue activo hasta que se decida el cambio: no pongas el repositorio en privado antes, porque el enlace antiguo dejaría de funcionar.
- Entrada con **nombre + primer apellido + PIN de 4 cifras**. El dispositivo recuerda la sesión (token en localStorage). En otro dispositivo se entra con nombre y PIN. Bloqueo de 15 minutos tras 5 intentos fallidos. Los administradores pueden cambiar un PIN.
- **Administración (cambio de Marc, 18/12):** una sola cuenta, **«Admin Fantasy»** (`settings.admins = ["admin fantasy"]`), que no juega: sin quinteto ni mercado, fuera de la clasificación y de las jornadas. Marc, Quintana y Pol juegan con cuentas normales. Para aplicarlo en una base ya creada: `supabase/04_admin_aparte.sql`.

**Plantilla y mercado**
- **Botón «Guardar plantilla»:** NADA se guarda solo. Ventas, posiciones y capitán son un borrador hasta guardar. Si sales sin guardar, aviso y se descarta. Al cerrarse la jornada cuenta la última plantilla guardada. Ellos rechazaron expresamente el guardado automático del prototipo.
- **Sin botón «Reiniciar mi equipo»:** lo rechazaron expresamente.
- **Clasificación compartida (nueva):** el quinteto guardado de los demás se ve siempre, con capitán y posiciones, y se le pueden hacer ofertas en cualquier momento (Quintana, 29/12; antes, solo a partir de la foto del bloqueo). El borrador sin guardar no se ve.

**Puntuación (aprobada)**

| Concepto | Puntos |
| --- | --- |
| Punto anotado | +0,5 |
| Triple anotado (extra) | +0,5 |
| Tiros libres fallados | −0,5 por cada 2 (1 fallado no resta; 3, −0,5; 4, −1) |
| Falta personal | −0,5 a partir de la 3.ª (las 2 primeras no restan) |
| Eliminado por 5 faltas (extra) | −2 |
| +/- | +1 por cada 10, redondeado, como mucho +2 o −2 |
| Haber jugado | +1 |
| Más de 20 minutos | +1 |
| Victoria | +2 con 10 minutos o más; +1 con menos (sin minutos, como el Júnior: +2) |
| Capitán | ×2 |
| Hueco vacío | −4 |

- **Puntuación nueva (estudio de Marc, `docs/ESTUDIO_PUNTUACION.md`, aprobada por Quintana y Pol el 21/12 con dos cambios: la eliminación sigue en −2 y los tiros libres restan por parejas en vez de −0,25).** Va en `calc_points` (`01`) y los ajustes en `supabase/06_puntuacion.sql`. Las claves nuevas de `weights` (`tl_per`, `foul_free`, `pm_cap`, `win_min`, `win_short`) son opcionales: con los pesos antiguos guardados en una jornada da lo mismo que antes. El desglose de `web/app.js` (`calc`, `breakdown`) repite la misma fórmula.

- **Decisión de Marc (22/12): nadie lleva +/- ni minutos.** Las estadísticas salen de las actas que el club manda por correo (Claude las lee del Gmail del proyecto al final de cada jornada); van a jugar 5 equipos (2 sénior, Júnior y 2 cadetes) y solo los sénior salen en Basquet Hero. Con los 164 partidos sénior, la media baja de 4,54 a 4,31 puntos por partido. Aplicado con `supabase/08_actas_y_fotos_menores.sql`: `pm_per10 = 0`, `min20 = 0`, sin `win_min` (victoria +2 siempre), `has_pm_min = false` en todos los equipos; Reglas y desglose esconden lo que pesa 0; la importación de Basquet Hero ya no corre sola (solo a mano).
- **Partidos y actas (24/12, tras simular 3 jornadas enteras):** si el partido tiene resultado, la victoria sale del resultado y no de la casilla. Un acta o un partido ya puntuados no se cambian ni se borran. Borrar un partido borra su acta. «Añadir partido» no pisa uno que ya existe. Una semana sin partidos no cuenta en la numeración de las jornadas. Supabase devuelve como mucho 1.000 filas por petición: en la web, las tablas que crecen se leen con `allRows`.

- **Desglose visible para todos:** cada partido de cada jugador muestra de dónde salen sus puntos. Un ajuste manual de un administrador aparece con su motivo.

**Pujas, ofertas, ligas y demás ideas (acordado por los tres el 22/12)**
- Reglas completas en «Pujas, ofertas y ligas» de `docs/ESPECIFICACION.md`. Servidor en `supabase/07_pujas_ligas_y_mas.sql` (tablas en `01`).
- **Ya no se ficha con `save_team`:** solo vende, mueve y cambia el capitán. Se ficha con `place_bid` (se resuelve a las 12:00) o `make_offer`/`answer_offer`; ambas acaban en `sign_player`.
- `ensure_snapshots` pone el juego al día por orden de hora: resuelve pujas (`resolve_auction`), hace fotos y fija el mercado del día en `market_days`. Quien toque dinero o quintetos llama antes a `ensure_snapshots()` y a `game_lock()`, y vuelve a leer al participante.
- **Se juega por ligas (Marc, 24/12; cambia lo del 22/12):** mercado (`market_days.league_id`, `ensure_market(liga)`), pujas (`bids.league_id`, un ganador por liga), ofertas y copias son de cada liga privada. La general es solo la clasificación de todos: ya no hay `in_general` ni `set_general`.
- Una liga por persona (`participants.league_id`) y obligatoria para jugar. `register` ya no da equipo: lo hace `start_team` desde `create_league` y `join_league`. Al salir (`drop_from_league`) se queda sin equipo y con el saldo inicial. `team_since` marca desde cuándo cuenta su dinero. `round_lineups` y `round_results` guardan la liga con la que se jugó.
- Copias por jugador: 1 de cada 3 de su liga, mínimo 2 (`copies_cap(liga)`, `copies_of(jugador, liga)`). Porra: 0,2 M + 0,3 M, solo dinero.
- **Aplazado, no hacer todavía:** banquillo; clausulazos y recompensas por victorias y clasificación. De los clausulazos hay una propuesta sin aprobar en `docs/ESTUDIO_CLAUSULAZOS.md` (Quintana, 24/12).
- **`matches.result` lleva siempre primero nuestros puntos**, también fuera de casa.

**Economía (como en el prototipo)**
- **Economía nueva (propuesta de Marc, aprobada por Quintana y Pol el 21/12; `supabase/05_economia.sql`):**
  - Saldo inicial de 10 M y tope de 25 M para el quinteto inicial.
  - Valor = 1 M + 0,8 M por punto de media de los **últimos 5 partidos jugados**, entre 0,5 y 10 M. Con menos de 3 partidos, los que faltan cuentan como 3 puntos. Lo calcula `value_calc` en la vista `player_stats`, que también da `value_change` (lo que cambió con el último partido). Todo editable desde Ajustes del panel.
  - Los ejemplos de `docs/ESTUDIO_ECONOMIA.md` usan la media de toda la temporada; la app usa los últimos 5, como dice la propuesta.
- 60.000 € por punto. El saldo nunca baja de 0.
- Estrella = media de 7,5 o más (antes 6,5; subida el 21/12 con la puntuación nueva).
- Mercado de 7 jugadores en cada liga, el mismo para todos sus miembros, que cambia a las 12:00 (hora de España).
- Lo fichado hoy no se vende hasta el siguiente mercado.
- **Cierre de la jornada (cambio de Marc, 19/12):** 12 h antes del primer partido se hace la foto de los quintetos (`round_lineups`) y esa foto es la que puntúa. Con la jornada en juego **sí se puede cambiar la plantilla**: `save_team` asegura antes la foto y lo guardado vale para la siguiente. `me` devuelve la foto en `locked_lineup`. La jornada deja de estar en juego a las 00:00 del día siguiente al último partido.
- Regla «nadie puede tenerse a sí mismo».
- **Datos del jugador al registrarse (encargo de Marc, forma decidida por Quintana el 21/12):** quien enlaza su cuenta con su ficha pasa por tres pasos separados y en este orden: posición, estado y foto, cada uno con su «Ahora no». Todos tienen el paso de la foto, también los menores. Después se cambian desde «Cambiar mis datos» en Mi quinteto. `set_my_player_info` solo toca la ficha enlazada y apunta cada cambio en `player_edits`, que solo ve el administrador.
- **Enlace participante ↔ jugador (Marc, 18/12):** al registrarse, `find_players_for_name` busca jugadores sin cuenta con un nombre parecido (`name_score`: idéntico, o nombre + algún apellido con una letra de margen en palabras de 4 letras o más; si escribe una sola palabra, vale que sea un apellido: «Quintana»; si escribe nombre y apellido, coincidir solo en uno no cuenta). Si elige su ficha, la cuenta se guarda con el nombre completo del jugador y la web pregunta «¿Eres tú?». `register(nombre, pin, p_player_id)`: null = solo si el nombre es idéntico, 0 = no es jugador del club, otro = el elegido. Un jugador solo puede estar enlazado a una cuenta.
- El jugador #25 del sénior femenino se muestra como **«Belén»** (en Basquet Hero es Luz Rivas). Por eso los nombres que muestra la app son editables y los jugadores se identifican por equipo + dorsal, no por nombre.

## Fuentes de datos y restricciones (importante)

- **Basquet Hero** (`stats.basquethero.cat`): su robots.txt permite páginas públicas y prohíbe `/api/`. De la ficha de cada jugador se lee la tabla del registro de partidos (J, rival, resultado, nota, pts, 2P, 3P, TL, faltas, valoración, +/-, minutos). Las páginas de equipo y de jugador vienen renderizadas en el servidor; el calendario se pinta en el navegador.
  - Sénior M: `/liga/2a-territorial-m-tgn-grup-02-2026-27/equipo/92379`
  - Sénior F: `/liga/1a-territorial-f-tgn-grup-01-2026-27/equipo/93243`
  - No cubre categorías júnior.
- **FCBQ (basquetcatala.cat):** sus condiciones **prohíben la extracción automática** y la web devuelve 403 a los bots. **No la uses ni intentes saltarte el bloqueo.** El Júnior se mete a mano en el panel de administrador. **Respuesta de la FCBQ (23/12):** no autorizan sacar datos de su web de forma automática. La vía es su portal Open Data, para clubs afiliados (https://www.basquetcatala.cat/pagina/8516), y se ofrecen a revisar una breve descripción de la app. Open Data es de pago (precios publicados para 2021-22: 25 €+IVA al mes, o 30 €+IVA con las actas) y el contrato lo firma el club. **Marc lo descarta por ahora (23/12): cuesta dinero.** Se sigue con las actas. Hasta tener su visto bueno, nada automático con sus portales.
- **Fotos:** las de Basquet Hero son fotos de ficha de la FCBQ alojadas en su CDN. Por la prohibición anterior no se copian. Los administradores las suben desde el panel: se recortan, se reducen a JPEG de 220 px y se guardan como data URL en `players.photo`. Ellos dicen tener permiso de todos los jugadores. **Menores (Júnior y cadetes: todo equipo que no es SM ni SF, `isMinor` en la web): su foto solo sale si la sube el propio jugador al entrar con su cuenta** (decisión de Marc, 22/12). El panel no puede subirla, solo quitarla (`admin_set_photo` lo impide), y no cuentan como «sin foto» en los pendientes. En las imágenes salen con el nombre de pila (`pubName`).
- **Escudo:** se tomó de Basquet Hero y está en `web/escudo.png`. Los iconos de la app se generan a partir de él. El de Basquet Hero medía 150 px y se veía pixelado: el 24/12 Marc lo hizo redibujar en vectorial (`docs/escudo.svg`), calcado del original. Si el club pasa su archivo original, se sustituye.

## Estructura

- `supabase/01_schema.sql`:
  - tablas, RLS y lectura pública;
  - vistas `rounds_v` (número, bloqueo y desbloqueo calculados) y `player_stats`;
  - `calc_points`, `market_players` (aleatorio fijo por día con md5) y `ensure_snapshots` (foto de los quintetos al llegar el bloqueo, hecha de forma perezosa desde `me`, `save_team` y `register`).
- `supabase/02_functions.sql`: RPC `register`, `login` (devuelve `{error}` en vez de lanzar una excepción, para conservar el contador de intentos), `me`, `save_team` (valida todo en el servidor), `get_ranking`, `get_participant`, `admin_*` e `import_bh` (solo `service_role`). Control de participantes (Quintana, 19/12): la tabla `lineup_log` (en `01`) guarda cada alineación con su saldo, escrita por `log_lineup` desde `register`, `save_team` y `admin_link_player`; `participant_flags` calcula los avisos; `admin_list_participants` y `admin_participant_detail` alimentan la sección «Control de participantes» del panel. `lineup_log`, `log_lineup` y `participant_flags` no son accesibles con la clave anon. Datos del jugador (Quintana, 21/12): tabla `player_edits`, `set_my_player_info` y `admin_player_edits`.
- `supabase/05_economia.sql` y `supabase/06_puntuacion.sql`: ponen los ajustes de la economía y la puntuación nuevas en una base ya creada (`01` no cambia ajustes que ya existen). `supabase/07_pujas_ligas_y_mas.sql`: se ejecuta siempre después de `02`. `supabase/una_vez/`: arreglos de datos que se ejecutan una sola vez en la base real. `supabase/pruebas/liga_de_ejemplo.sql` (Marc, 22/12): liga inventada con 10 jornadas puntuadas, solo para la base de pruebas (se niega a ejecutarse sin `settings.es_pruebas`); se ve en la web publicada con `?bd=pruebas`.
- **Panel de administrador (Quintana, 21/12):** pensado solo para el ordenador. Menú lateral (Resumen, Participantes, Jornadas, Jugadores, Cambios de los jugadores, Calendario, Júnior, Ajustes), tablas ordenables y la ficha al lado de la lista. Se prueba a 1280 y 1440 px. Lo que ven los participantes sigue siendo móvil primero. **Rediseño de Marc (22/12):** la cuenta de administrador siempre ve el panel con el menú lateral fijo (grupos Control, Jornadas, El club y «Lo que ven los participantes»), también en Partidos, Jugadores, Clasificación y Reglas, que se pintan dentro del panel (`adminShell` en `app.js`). Sin barra de pestañas ni botón «Admin». **Imágenes para WhatsApp (Marc, 22/12):** sección del panel que crea, en 1080 × 1350, el resumen de la jornada, el quinteto ideal sobre la pista, el recordatorio del cierre, el jugador del mes y el salón de la fama, con «Copiar» y «Descargar» (`poster`, `imgIdeal`, `imgLock`, `imgMonth`, `imgHall` y `admShare` en `app.js`). Solo con datos públicos; los del Júnior salen solo con el nombre de pila (`pubName`). En la web, el quinteto ideal se pinta sobre la pista (`idealCourt`). **Rediseño de lo que ven los participantes (Marc, 22/12):** 7 pestañas, con «Jornada» (`viewJornada`: resumen, quinteto ideal, tu jornada, votación del mes y salón de la fama); la clasificación solo tiene la tabla. Los participantes no crean imágenes: solo el panel. «Mi quinteto» lleva la lista de lo que falta antes del cierre (`todoHtml`). En las ventanas se desplaza `#sheet-body`, no `.sheet-card`.
- `supabase/03_seed.sql`: generado con `python3 scraper/make_seed.py` a partir de `scraper/bh_seed.json`. Contiene los 28 jugadores sénior, 164 partidos y el calendario futuro. La semana del 14/12 tenía el bloqueo fijado a mano para el 18/12 a las 22:45; desde el 21/12 ya no es jornada fantasy (ver Jornadas fantasy).
- **Equipos que descansan (Quintana, 24/12):** cada categoría tiene su número de jornadas (`teams.league_rounds`: SM 26, SF 22; los cadetes, 18 cuando se añadan) y los partidos se juntan por semana, nunca por la J de su liga. Quien no tiene partido suma 0. La web lo avisa (`restText` en `app.js`: quinteto, mercado, ficha y «Antes del cierre»). Un equipo sin más partidos sale del mercado y del reparto inicial (`team_can_score` en `01`), pero solo si está metida la última jornada de su liga; un aplazado no cuenta hasta tener fecha nueva. Al añadir un equipo, pon su `league_rounds`.
- **Jornadas fantasy:** una por semana (lunes a domingo). `round_for_date` asigna cada partido a su semana. **La liga fantasy empieza la semana del 4/1/2027 (Marc, 21/12):** esa es la jornada 1. `settings.season_start` hace que los partidos anteriores no tengan jornada (cuentan solo para la media y el valor). Aplicado en la real con `supabase/una_vez/2026-12-21_jornada1_en_enero.sql`.
- `web/`: HTML, CSS y JS sin herramienta de compilación. `app.js` lleva toda la interfaz. supabase-js v2.45.4 en versión UMD desde jsDelivr. `config.js` lleva la URL y la clave anon.
- `scraper/import.mjs` + `.github/workflows/importar-estadisticas.yml`: lunes y martes a las 07:00 UTC. Usa node-html-parser y llama a la RPC `import_bh` con la clave de servicio. `node scraper/import.mjs --dry` prueba la lectura sin escribir nada.
- `LEEME.md`: guía de instalación para ellos (también en PDF).

## Estado a 18/12/2026, 15:30

- **Código terminado.** La interfaz se probó con Playwright contra un servidor simulado con los datos reales, sin errores en ninguna pantalla ni en el panel de administrador. El lector de Basquet Hero se probó con una tabla real.
- **El SQL no se ha ejecutado nunca contra un Postgres real**: el entorno del chat lo bloqueó. Lo primero es ejecutarlo y corregir lo que falle. Puntos a vigilar:
  - grants y RLS con las vistas `security_invoker`;
  - `pgcrypto` en el esquema `extensions`;
  - la tabla temporal en `draw_initial_team`;
  - los `for e in select * from jsonb_array_elements(...)` con `e jsonb`.
- **Instalación:** David estaba creando el proyecto de Supabase. Se le recomendó marcar Enable Data API, Grant API access to new tables y Enable RLS on new tables. El repositorio de GitHub se montó el 18/12 a las 16:00 (de Marc). El 18/12 se ejecutó el SQL en Supabase (proyecto `fantasy-cb-vilaseca`, de Quintana) y `config.js` ya tiene la URL y la clave anon. Faltan los secretos, activar Pages y probar la Action. Ojo: la Action solo se ejecuta si el repositorio tiene GitHub Actions activado, y los secretos los pone quien tenga permisos de administrador del repositorio (Marc).

## Pendiente

1. ~~Ejecutar `01`, `02` y `03` en Supabase~~ (hecho el 18/12, sin errores). Falta probar el flujo completo en la web desplegada: registro, guardar plantilla, mercado, bloqueo, puntuar jornada y desglose.
2. El repositorio es público y desde el 18/12 está en la organización de GitHub `fantasy-cbv`: https://github.com/fantasy-cbv/fantasycbv. Marc y Quintana son Owners, así que cualquiera de los dos puede activar Pages y poner los secretos. Pages está activado desde el 20/12 (Source: GitHub Actions) y la web está publicada en https://fantasy-cbv.github.io/fantasycbv/, conectada a la base real. La base real tiene el SQL al día desde el 20/12 (commit ed60a0e). Desde el 20/12, Marc también es **Owner** de la organización de Supabase de Quintana («Quintana-04's Org», proyecto `fantasy-cb-vilaseca`): los dos pueden ejecutar SQL en la base real. Faltan los secretos `SUPABASE_URL` y `SUPABASE_SERVICE_KEY`.
3. **Júnior femenino** (equipo `JF`, «CB Vila-seca Blau 2010»): la plantilla y el calendario los meterán ellos más adelante. Decidir si se compensa que no tenga +/- ni minutos.
4. Las posiciones de los jugadores las ponen ellos a mano en el panel. Quien deja el club se da de baja desde el panel (`admin_retire_player`, Marc 20/12): no se borra, sale de los quintetos pagando su valor (movimiento `baja`) y `me` devuelve el aviso en `retired_sales`. Aplicado en la base real.
   **Estudio de la economía:** `docs/ESTUDIO_ECONOMIA.md` (Marc, 20/12). Propuesta pendiente de decidir entre los tres.
5. Prueba de la sesión recordada en móviles: Safari, Chrome, WhatsApp, Instagram y el atajo en pantalla de inicio (tabla en `LEEME.md`).
6. Revisar con datos reales el umbral de estrella y la fórmula del valor de mercado.
7. Partidos del 19/12 (antes de la liga fantasy, solo cuentan para las estadísticas): SM vs CB Constantí Black a las 17:45 en casa; SF en Cunit a las 16:30. El Júnior juega el sábado a las 10:45 (sin datos todavía).

## Convenciones

- **Móvil primero (Marc, 19/12):** casi todos entrarán desde el móvil. Todo cambio visual se diseña y se prueba a 375 px y a 320 px de ancho.
- **Diseño (Marc, 19/12):** pabellón de noche con el azul y el oro del escudo; ya no copia el prototipo de Muse. Detalles en «Diseño visual» de `docs/ESPECIFICACION.md`. Usa las variables de `web/styles.css`; el oro se reserva para lo importante.
- Textos de la app en castellano, en un tono cercano. Todo valor que venga de la base de datos se escapa con `esc()` antes de meterlo en el HTML.
- Ninguna regla del juego se fía del cliente: toda validación va en las funciones SQL `security definer`, y el cliente solo muestra.
- No pongas nunca la clave `service_role` en `web/`.
