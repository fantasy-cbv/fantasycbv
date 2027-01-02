# Quinteto CB Vila-seca (antes «Fantasy CB Vila-seca»)

Dec 18, 2026 · @David

## Objetivo y contexto

Construir una app web de fantasy para el CB Vila-seca, al estilo de Biwenger, que se use desde un enlace sin pasar por ninguna IA. Cada participante monta un quinteto con jugadores reales del club, ficha en un mercado diario y suma puntos según lo que hacen esos jugadores en sus partidos.

- **Punto de partida:** un prototipo hecho en Muse (Meta), «Fantasy CB Vila-seca». Se replican sus 5 pestañas y sus reglas. El diseño es propio desde el 19/12 (ver «Diseño visual»).
- **Mejoras sobre el prototipo:** datos guardados en un servidor común (no en el navegador de cada uno), clasificación compartida, puntuación automática con fórmula propia y desglose de puntos visible para todos.
- **Idioma de la app:** castellano.

## Plataforma, acceso y participantes

La app es una web que se abre desde un enlace en el navegador del móvil o del ordenador, sin descargas ni tiendas de apps.

- **Instalable:** se puede añadir a la pantalla de inicio del móvil y abrir a pantalla completa, como una app.
- **Datos en el servidor:** quintetos, saldos, fichajes, puntos y clasificación se guardan en una base de datos común. Cada participante recupera su equipo desde cualquier dispositivo.
- **Registro:** solo la primera vez. Se pide nombre y primer apellido de verdad (por ejemplo, Pol Roldan) y un PIN de 4 cifras que elige el participante. Solo con el nombre no se puede entrar. El nombre sirve para identificar al participante y para aplicar la regla «nadie puede tenerse a sí mismo».
- **Datos del jugador (21/12):** si quien se registra es jugador del club y confirma «¿Eres tú?», pasa por tres pantallas separadas, en este orden: su posición, su estado (disponible, en duda, lesionado o sancionado) y su foto. Cada una tiene su «Ahora no», así que puede poner la posición y el estado y saltarse la foto. Las jugadoras del Júnior no tienen el paso de la foto: la sube el club con el permiso de las familias. Después lo puede cambiar desde «Cambiar mis datos» en Mi quinteto. Solo puede tocar su propia ficha; el administrador ve cada cambio y lo puede corregir.
- **Sesión recordada:** después de registrarse, el dispositivo recuerda la cuenta y al abrir el enlace se va directo a Mi quinteto, sin volver a escribir el nombre. En otro móvil u ordenador se entra con nombre y PIN. El PIN impide que alguien entre con el nombre de otro.
- **Recuperar el PIN:** si alguien lo olvida, un administrador se lo restablece desde su panel.
- **Navegadores de WhatsApp e Instagram:** al tocar un enlace dentro de estas apps se abre su navegador interno, que puede olvidar la sesión al cerrarse. El equipo no se pierde porque está en el servidor; como mucho hay que volver a poner nombre y PIN. Si la app detecta que está en uno de esos navegadores, muestra un aviso con los pasos para abrirla en Chrome o Safari.
- **Atajo en la pantalla de inicio:** tras registrarse, la app explica cómo añadirla a la pantalla de inicio (iPhone: Safari, Compartir, «Añadir a pantalla de inicio»; Android: Chrome, menú, «Añadir a pantalla de inicio»). Es la forma recomendada de entrar siempre.
- **Por comprobar antes de construir:** cómo entra la gente de fuera (si basta con el enlace o hay que invitar a cada participante) y cómo se evita que alguien entre con el nombre de otro.
- **Roles:** participantes normales y administradores, que tienen una pantalla propia. La administración se hace con una cuenta aparte, «Admin Fantasy», que no juega ni sale en la clasificación; todos los organizadores juegan con cuentas normales. Cualquier ajuste manual de puntos queda visible para todos con su motivo.

## Equipos, jugadores y fuentes de datos

Entran en el fantasy los jugadores de 3 equipos del club. Los dos sénior se leen de Basquet Hero; el Júnior se mete a mano.

| Equipo | Liga | Jugadores | Fuente de datos |
| --- | --- | --- | --- |
| CB Vila-seca (Sénior masculino) | 2a Territorial, Grup 02 Tarragona | 13 | [Basquet Hero](https://stats.basquethero.cat/liga/2a-territorial-m-tgn-grup-02-2026-27/equipo/92379) |
| Mi Alcampo / Garcia Riera CB Vila-seca (Sénior femenino) | 1a Territorial, Grup Únic Tarragona | 15 | [Basquet Hero](https://stats.basquethero.cat/liga/1a-territorial-f-tgn-grup-01-2026-27/equipo/93243) |
| CB Vila-seca Blau 2010 (Júnior femenino promoció) | C.T. Júnior Femení Promoció | Pendiente | A mano, desde el panel de administrador |

**Datos de cada jugador:** nombre, dorsal, equipo, posición (base, escolta, alero, ala-pívot, pívot), estado (disponible, en duda, lesionado, sancionado), valor de mercado, puntos totales, media e historial de puntos por jornada.

**Datos por partido que da Basquet Hero (sénior):** puntos, tiros de 2, triples, tiros libres anotados/intentados, faltas, +/-, minutos y resultado del partido. No hay rebotes, asistencias ni robos porque el acta de estas ligas no los recoge.

- **Nombre visible:** cada jugador tiene un nombre que muestra la app, editable por los administradores, que puede ser distinto del de Basquet Hero. Por ejemplo, el prototipo muestra a la #25 del sénior femenino como «Belén», que en Basquet Hero es Luz Rivas. Para leer las estadísticas, cada jugador se identifica por equipo y dorsal, no por el nombre.
- **Posiciones y estados:** Basquet Hero no los da; los asignan los administradores.
- **Fotos:** todos los jugadores han dado permiso. Las de los sénior se toman de las que usa el prototipo de Muse o, si no hay, de su ficha en Basquet Hero. Los administradores pueden cambiar cualquier foto. Las del Júnior las facilita el club, con el permiso de las familias por ser menores. Quien no tenga foto sale con una camiseta con su dorsal, del color de su equipo.
- **Web de la Federació (FCBQ):** no se usa. Sus condiciones prohíben la extracción automática de datos.
- **Calendario:** de la sección de partidos de cada liga en Basquet Hero (fecha, hora, rival, casa/fuera, pabellón). El del Júnior lo meten los administradores.

## Reglas del juego

Las reglas son las del prototipo de Muse, sin cambios.

1. **Nadie puede tenerse a sí mismo (regla principal).** Un participante que también juega en el club no puede estar en su propio quinteto: no le toca en el reparto inicial ni puede ficharse. Los demás sí pueden ficharle, y él sigue saliendo en el mercado y en Jugadores como cualquiera.
2. **Al entrar en una liga: 5 al azar y 10 millones.** Para jugar hace falta estar en una liga privada: se crea o se entra con un código. En ese momento cada participante recibe 5 jugadores al azar, uno por posición, y 10 M de saldo. En el reparto nunca salen estrellas (media fantasy de 7,5 o más), lesionados, sancionados, jugadores que apenas han jugado ni él mismo. El quinteto inicial no pasa de 25 M de valor y el capitán inicial es el de mejor media. No hay ninguna opción para reiniciar el equipo y volver a recibir otros 5.
3. **Quinteto y capitán.** 5 jugadores colocados en la pista por posición. Tocando a dos se intercambian de posición. El capitán suma el doble y tiene que ser uno de tus jugadores; si lo vendes, eliges otro antes de confirmar. Ningún cambio en el equipo se guarda solo: fichajes, ventas, cambios de posición y de capitán quedan como borrador, con el saldo previsto a la vista, hasta pulsar «Guardar plantilla». Si sales sin guardar, la app avisa y el borrador se descarta. Al cerrarse la jornada cuenta la última plantilla guardada.
4. **Posiciones vacías.** Cada hueco sin jugador resta 4 puntos en la jornada, también con el quinteto vacío (5 huecos = −20).
5. **Mercado diario de 7, con pujas (22/12).** Cada día salen 7 jugadores al azar en cada liga, los mismos para todos sus miembros, y se renueva a las 12:00 (hora de España). Se puja por ellos; ver «Pujas, ofertas y ligas».
6. **Fichar y vender.** Se ficha ganando una puja o cerrando una oferta con otro participante, nunca al guardar la plantilla. Vender suma el valor al saldo y deja el hueco libre; se confirma al guardar.
7. **No se vende lo fichado hoy.** Un jugador fichado queda bloqueado para la venta hasta que abra el siguiente mercado (12:00). Los 5 iniciales se pueden vender desde el primer día.
8. **Cierre de la jornada (cambio de Marc, 19/12).** 12 horas antes del primer partido de la jornada (de los 3 equipos) se guarda una foto de cada quinteto con su capitán, y esa foto es la que puntúa. Con la jornada en juego se puede seguir fichando, vendiendo, moviendo jugadores y cambiando de capitán: esos cambios valen para la jornada siguiente. La jornada deja de estar en juego a las 00:00 del día siguiente al último partido, aplazados incluidos. Una vez hecha la foto, la jornada sigue cerrada aunque se aplace o se mueva el partido que marcaba el cierre; solo la reabre un administrador poniéndole una hora de cierre que aún no haya llegado, y entonces se hace una foto nueva a esa hora (24/12).
9. **Quien entra en su primera liga con la jornada en juego** recibe igualmente sus 5 jugadores, que cuentan para esa jornada. También puede hacer cambios para la siguiente.
10. **Estados.** Disponible, en duda, lesionado o sancionado. Se puede fichar a alguien en duda o lesionado bajo tu riesgo: si no juega, suma 0.
11. **Jugadores es solo para consultar.** Desde esa pestaña no se ficha ni se vende.
12. **Gana quien más puntos acumule** a lo largo de la temporada.

## Pujas, ofertas y ligas (acordado por los tres el 22/12; por ligas desde el 24/12)

**Todo se juega dentro de cada liga privada (Marc, 24/12):** mercado, pujas, ofertas y copias. La general del club no es una liga: es la clasificación de todos.

- **Pujas:** cerradas: cada jugador del mercado muestra cuántas copias quedan y cuánta gente ha pujado hoy por él, pero no quién ni cuánto (Quintana, 29/12). Desde el valor del jugador. Se cambian o retiran hasta las 12:00. Gana la más alta; con empate, quien pujó antes. Quien pierde no paga nada y ve por cuánto se fue, pero no quién se lo llevó. Si a quien gana ya no le llega o no tiene sitio, pasa a la siguiente. Si nadie puja, no pasa nada.
- **Sitio:** con el quinteto completo se elige al pujar a quién se vende si se gana. Con un hueco libre no hace falta, y el mismo hueco vale para varias pujas y ofertas a la vez: se lo queda la primera que salga y las que ya no quepan no salen adelante ni se pagan (Quintana, 29/12). No se puede pujar más de lo que se tiene contando todas las pujas y ofertas abiertas (se descuenta lo que se cobraría por quien se vende).
- **Copias:** dentro de cada liga, un jugador lo tiene como mucho 1 de cada 3 miembros, redondeando hacia arriba y nunca menos de 2. Hasta 6 personas son 2; de 7 a 9, 3; de 10 a 12, 4. Las otras ligas no cuentan. Con 4 fijas, a partir de unos 16-18 participantes no quedaban jugadores para el reparto inicial. Los agotados no salen en el mercado. Editable en Ajustes.
- **Ofertas:** dinero a otro participante de la misma liga por cualquiera de los jugadores que tiene ahora, en cualquier momento (Quintana, 29/12; antes, solo por los del último quinteto cerrado), entre 1 y 2 veces su valor, para que no sirvan para pasarse dinero. 48 horas para aceptar o rechazar.
- **Ligas privadas:** una por participante, con código de invitación, y obligatoria para jugar. Así nadie suma en la general por varios equipos.
- **Cambiar de liga:** al salir se pierden el equipo y el saldo, y en la nueva se empieza con otro equipo y 10 M. Los puntos hechos siguen en la general; en la liga nueva se cuenta desde 0. En cada jornada puntúa un solo equipo, el que se tenía al cierre, y el premio en dinero no pasa al equipo nuevo. Salir y volver a entrar no sirve para buscar un reparto mejor.
- **General del club:** clasificación con los puntos de todos. Sin mercado, pujas ni límite: dos personas de ligas distintas pueden tener el mismo quinteto. Salen todos, no se elige.
- **«Este finde no juego»:** lo marca cada jugador en Mi quinteto o un administrador en «Disponibilidad» (también el estado). Caduca al pasar la jornada.
- **Porra:** hasta el cierre, quién gana cada partido del club: 0,2 M; 0,3 M más si la diferencia se acierta con 3 puntos de margen. Da dinero, no puntos. Se paga al puntuar; un partido sin resultado no cuenta.
- **¿Cuántos te tienen?:** porcentaje y capitanes en el último cierre, sin decir quién.
- **Logros:** 9, solo de adorno (mejor de la jornada, ideal, casi ideal, capitán acertado 3 seguidas, 100 puntos, pleno y diferencia exacta en la porra, primera puja, primer trato).
- **Resumen de la jornada:** en Clasificación, con imagen para WhatsApp o Instagram. Los nombres del Júnior salen en ella solo con el nombre de pila.
- **Tu quinteto frente al ideal, gráfico de precios.** El recordatorio del cierre para el calendario y el grupo se quitó el 29/12 (Quintana). El aviso de cuándo se cierra la jornada solo sale en Mi quinteto.
- **Jugador del mes:** del día 1 al 7 se vota el del mes anterior, un voto por cuenta y nunca a uno mismo.
- **Salón de la fama:** «Ligas y temporada» → «Guardar en el salón de la fama». No borra ni reinicia nada.
- **Aplazado:** banquillo; clausulazos, junto con las recompensas por victorias y por clasificación.

## Sistema de puntuación

Cada partido se convierte en puntos fantasy con una fórmula propia, igual para los tres equipos salvo lo que el Júnior no puede medir. Sustituye a la tabla de notas de Basquet Hero que usaba el prototipo.

| Acción | Puntos | Sénior | Júnior |
| --- | --- | --- | --- |
| Cada punto anotado | +0,5 | Sí | Sí |
| Cada triple anotado (extra) | +0,5 | Sí | Sí |
| Cada 2 tiros libres fallados | −0,5 (1 fallado no resta; 3, −0,5; 4, −1) | Sí | Sí |
| Cada falta personal a partir de la 3.ª | −0,5 (las 2 primeras no restan) | Sí | Sí |
| Eliminado por 5 faltas (extra) | −2 | Sí | Sí |
| +/- del jugador | +1 por cada 10, redondeado, como mucho +2 o −2 | Sí | No |
| Haber jugado | +1 | Sí | Sí |
| Más de 20 minutos | +1 | Sí | No |
| Victoria del equipo | +2 con 10 minutos o más; +1 con menos | Sí | Sí (siempre +2: no hay minutos) |
| Capitán | ×2 sobre el total | Sí | Sí |

- **Puntuación nueva (21/12):** sale del estudio de Marc (`docs/ESTUDIO_PUNTUACION.md`) con dos cambios de Quintana y Pol: la eliminación por 5 faltas sigue restando 2, porque es difícil llegar y merece castigo, y los tiros libres fallados restan por parejas (−0,5 cada 2) para no meter cuartos de punto. Así las faltas normales y los tiros libres ya no hunden a nadie, la victoria con pocos minutos vale menos y el +/- deja de decidir tanto. Con los partidos de esta temporada, las medias suben (masculino de 4,7 a 5,6; femenino de 2,4 a 3,5) y los partidos en negativo bajan de 34 a 15.
- **No jugó:** 0 puntos.
- **Escala:** entre −2 y unos 15 puntos por partido, parecida a la del prototipo, para que la economía siga funcionando.
- **Pesos editables:** los administradores pueden cambiar cualquier peso; los puntos ya cerrados no se recalculan salvo que se pida.
- **Júnior:** sin +/- ni minutos de momento, porque no sabemos si el acta los recoge. Queda pendiente decidir si se compensa la desventaja (por ejemplo, +1 extra por haber jugado).

**Ejemplos reales (David Quintana, sénior masculino):**

- Jornada 3 contra CBAlcanar.com (94–41): 11 puntos, 0 triples, tiros libres 3/3, 1 falta, +33, 23 minutos, victoria → 5,5 + 0 + 0 + 0 + 2 (tope) + 1 + 1 + 2 = **11,5 puntos**.
- Jornada 1 contra El Carme Bàsquet (70–77): 22 puntos, 6 triples, 3 faltas, −7, 34 minutos, derrota → 11 + 3 − 0,5 − 1 + 1 + 1 = **14,5 puntos**.

## Economía: saldo, premios y valor de mercado

Cada punto fantasy del quinteto en una jornada da 60.000 € de saldo, y el valor de cada jugador depende de los puntos que lleva.

- **Saldo inicial:** 10 M (economía nueva, aprobada el 21/12; antes 20 M).
- **Premio por jornada:** 60.000 € por punto del quinteto, con el capitán doble y los −4 de cada hueco vacío incluidos. Ejemplo: 30 puntos = 1,8 M; 30 puntos con un hueco vacío = 26 puntos = 1,56 M.
- **Solo cuentan los puntos hechos estando en tu quinteto:** los anteriores al fichaje no se cobran, y si vendes a alguien antes de que se puntúe la jornada, sus puntos ya no son tuyos.
- **Puntos negativos:** restan 60.000 € por punto, pero el saldo nunca baja de 0.
- **Cuándo se cobra:** se suma al saldo al puntuarse la jornada y se ve en Mi quinteto con su desglose: puntos de los jugadores, resta por huecos vacíos y total.
- **Valor de mercado (economía nueva, aprobada el 21/12):** 1 M + 0,8 M por cada punto de media en los últimos 5 partidos jugados, entre 0,5 y 10 M. Si lleva menos de 3 partidos, los que faltan cuentan como 3 puntos. Así el precio dice cómo está jugando ahora: sube en racha y baja cuando no. Una flecha indica cuánto ha cambiado con el último partido. Todos estos números se cambian desde Ajustes del panel. Estudio y motivos en `docs/ESTUDIO_ECONOMIA.md`.
- **Estrellas:** jugadores con media fantasy de 7,5 o más (subido el 21/12 con la puntuación nueva, porque las medias suben).

## Pantallas de la app

La app tiene una pantalla de entrada y 6 pestañas en una barra inferior: las 5 del prototipo más Clasificación. Los administradores ven también el panel de administrador.

- **Entrada:** escudo, «Quinteto CB Vila-seca», resumen de 3 líneas de cómo funciona, aviso destacado «Pon tu nombre y tu primer apellido», campo de nombre, botón «Recibir mis 5 jugadores» y botón secundario «Ver las reglas y cómo funciona».
- **Mi quinteto:**
  - Aviso del próximo cierre, con fecha y hora exactas al desplegarlo. Con una jornada en juego, dos botones: «Para la jornada N» (se puede cambiar) y «Jugando la N» (la foto que puntúa, solo para ver).
  - Tres datos: saldo, valor del equipo y puntos del quinteto.
  - Bloque «Premio por jornada» con el desglose de la última jornada puntuada.
  - Pista de baloncesto dibujada con los 5 jugadores en su posición (foto o camiseta con el dorsal, nombre, posición, valor) y la marca «C ×2» en el capitán. Tocar a dos los intercambia. Con cambios sin guardar aparece el aviso «Tienes cambios sin guardar» y un botón fijo «Guardar plantilla»; al guardar, el mensaje «Plantilla guardada».
  - Una tarjeta por jugador: dorsal, equipo, media, valor y flecha de cambio, últimas notas en colores, botones «Vender por X M» y «Hacer capitán».
- **Mercado:** aviso del cierre de la jornada, cuenta atrás hasta la renovación de las 12:00, saldo, buscador entre los 7 de hoy y una tarjeta por jugador. El botón cambia según el caso: «Pujar desde X M», «Has pujado X M», «En tu equipo», «Quinteto completo: vende a alguien», «Saldo insuficiente» o «Eres tú» (en la tarjeta del propio participante).
- **Partidos:** partidos de la próxima jornada de los 3 equipos: categoría y liga, número de jornada, casa o fuera, rival, fecha, hora y pabellón. Debajo, resultados de la jornada anterior.
- **Jugadores:** los jugadores de los 3 equipos, solo para consultar. Buscador, filtros por equipo, orden por media, puntos o nombre. Cada uno con estado, puntos totales y últimos 5 partidos en colores.
- **Clasificación (nueva):** todos los participantes ordenados por puntos totales, con los puntos de la última jornada y el valor del equipo. Tocar a un participante muestra su quinteto actual, también antes del bloqueo.
- **Reglas:** regla principal destacada, «Cómo funciona, paso a paso» en 6 pasos, todas las reglas y la tabla de puntuación.
- **Colores de las notas:** azul 10 o más, verde de 6 a 9, naranja de 1 a 5, gris 0 y rojo negativo.

## Ficha del jugador y desglose de puntos

Al tocar cualquier jugador, en cualquier pestaña, se abre su ficha, y cualquier participante puede ver de dónde sale cada puntuación.

- **Cabecera:** foto o iniciales, nombre, dorsal, equipo, posición, estado, valor con flecha de cambio, puntos totales y media.
- **Lista de jornadas:** una fila por jornada con rival, resultado y puntos. Al tocarla se despliega el desglose.
- **Desglose:** una línea por concepto de la fórmula con el dato real y los puntos que da. Las que suman en verde, las que restan en rojo y el total en grande.
- **Ajustes manuales:** si un administrador corrige unos puntos, aparece una línea «Ajuste del administrador» con los puntos y el motivo.
- **Jornadas sin jugar:** «No jugó: 0 puntos», «Lesionado» o «Sancionado».
- **Capitán:** en la ficha general salen los puntos sin multiplicar. En tu quinteto aparece una línea más, «Capitán ×2».
- **Desglose de tu jornada (en Mi quinteto):** lo que hizo cada jugador, el capitán doble, los −4 por hueco vacío, el total y el dinero ganado.
- **Botones:** «Pujar» si está hoy en el mercado y «Vender» si se abre desde Mi quinteto. Desde Jugadores o Clasificación, solo consulta.

Ejemplo de desglose:

```markdown
Jornada 3 · CB Vila-seca 94–41 CBAlcanar.com · 11,5 puntos
  11 puntos anotados ............ +5,5
  0 triples ..................... 0
  Tiros libres 3/3 .............. 0
  1 falta personal .............. 0   (las 2 primeras no restan)
  +/- de +33 .................... +2  (como mucho ±2)
  Ha jugado ..................... +1
  23 minutos (más de 20) ........ +1
  Victoria ...................... +2
  Total ......................... 11,5
```

## Automatización y panel de administrador

Los puntos sénior se calculan solos cada semana; los administradores solo meten el Júnior y corrigen lo que salga mal.

**Ciclo de cada jornada:**

1. A las 12:00 de cada día se genera el mercado de 7 jugadores de cada liga, el mismo para todos sus miembros.
2. 12 horas antes del primer partido de la jornada se guarda la foto de todos los quintetos, que es la que puntúa.
3. A las 00:00 del día siguiente al último partido, la jornada deja de estar en juego.
4. El lunes por la mañana, una tarea programada lee en Basquet Hero el último partido de cada jugador sénior, aplica la fórmula y guarda los puntos con su desglose.
5. Con los puntos del Júnior ya metidos, la app puntúa cada quinteto, ingresa el premio, actualiza los valores de mercado y la clasificación.

- **Por comprobar antes de construir:** que la tarea programada puede leer Basquet Hero y escribir en la base de datos de la app de forma fiable.
- **Aplazados:** un partido aplazado puntúa en la jornada de la semana en que se juegue de verdad.
- **Semanas distintas en cada categoría (24/12):** una jornada del fantasy son los partidos del club de lunes a domingo, vaya cada equipo por la jornada de liga que vaya. Si un equipo descansa, sus jugadores suman 0 (no el −4 del hueco vacío) y la app lo avisa. Si juega dos veces, cuentan los dos partidos. Cuando un equipo acaba su liga, sus jugadores dejan de salir en el mercado y en el reparto inicial; quien los tenga los puede vender por su valor.

**Panel de administrador (solo organizadores):**

Se usa solo desde el ordenador (Marc, 21/12): menú lateral con las secciones, tablas grandes que se ordenan pulsando la cabecera, y la ficha de cada participante o jornada al lado de la lista. Al entrar, un **Resumen** enseña lo que hay que revisar: participantes con avisos, jornadas por puntuar, jugadores sin posición o sin foto y los últimos cambios que han hecho los jugadores en su ficha.


- **Puntos de la jornada:** ver los puntos calculados de cada jugador con su desglose, corregirlos con un motivo y confirmar la jornada.
- **Júnior:** formulario por partido con el resultado una vez y, por jugadora, puntos anotados, triples anotados, tiros libres fallados, faltas y si jugó.
- **Jugadores:** dar de alta, editar nombre visible, foto, dorsal, posición, equipo y estado. **Baja de quien deja el club (Marc, 20/12):** botón «Dar de baja» con doble confirmación. No se borra nada: deja de salir en el mercado, en Jugadores y en el reparto inicial, sale sola de los quintetos donde esté (se paga su valor y queda el movimiento «Baja del club») y quien la tenía ve un aviso en «Mi quinteto» durante dos semanas. Sus partidos y puntos pasados se mantienen y se puede recuperar.
- **Calendario:** revisar los partidos y meter los del Júnior.
- **Configuración:** pesos de la fórmula, horas de mercado y bloqueo, saldo inicial y premio por punto.
- **Control de participantes (encargo de Marc, 19/12):** es la primera sección del panel. Sirve para detectar trampas y llevar el control de las alineaciones.
  - **Lista:** de cada participante, el saldo, el valor del equipo, los huecos vacíos, los puntos, los fichajes y ventas, cuántas veces ha guardado y su última entrada. Salen primero los que tienen avisos. Hay un buscador.
  - **Avisos automáticos:** tiene más dinero del que sale de sus movimientos; se tiene a sí mismo o tiene un jugador repetido; ha fichado a alguien que no estaba en el mercado de ese día; ha vendido a alguien fichado ese mismo día; ha fallado el PIN 3 veces o más; ha entrado desde 4 sesiones distintas o más en una semana; ha guardado 15 veces o más en 24 horas. Un aviso no prueba nada por sí solo: indica a quién mirar.
  - **Ficha de cada uno:** alineación actual, con el valor de cada jugador y desde cuándo lo tiene; el dinero desglosado (inicial, ventas, fichajes y premios), comparando lo que debería tener con lo que tiene; todos sus movimientos; el historial de alineaciones, con lo que cambió cada vez (entra, sale, capitán) y el saldo de ese momento; el quinteto que puntuó en cada jornada; y sus sesiones (cuándo entró y la última vez). No se muestra ningún token ni PIN.
  - **Gestión:** desde la ficha se vincula al participante con su ficha de jugador y se le cambia el PIN.
- **Cambios de los jugadores (21/12):** tabla con cada cambio de posición, estado o foto que ha hecho un jugador desde su cuenta, con la fecha, el valor anterior y el nuevo. Los cambios a «en duda», «lesionado» o «sancionado» se resaltan.

## Diseño visual

Diseño propio (cambio de Marc, 19/12; antes copiaba el del prototipo de Muse). La idea es un pabellón de noche con los colores del escudo, pensado primero para el móvil. La pista es la protagonista y lo demás se mantiene tranquilo.

- **Colores:** fondo azul noche `#07164a`, paneles `#0e2468`, texto `#f1f6ff`, azul claro `#8fd6ff` para datos secundarios y oro `#ffc233` solo para lo importante: botón principal, pestaña activa, saldo y capitán.
- **Letra:** Saira en todos los tamaños, más ancha en los títulos y más estrecha en la pista.
- **Esquinas:** paneles y botones llevan dos esquinas opuestas redondeadas, por el ala del caballo del escudo.
- **Jugadores sin foto:** camiseta con dorsal; azul el sénior masculino, blanca el femenino y dorada el Júnior.
- **Escudo:** el del club, arriba en la pantalla de entrada, con las líneas de su ala. Se toma de Basquet Hero en la mejor calidad disponible.
- **Pista:** media pista reglamentaria en perspectiva, con el aro al fondo. El base va delante y los pívots junto al aro. Al intercambiar a dos jugadores se ve cómo viajan a la vez de un sitio al otro, en medio segundo, sin repintar la pantalla (Quintana, 2/1). Con «reducir movimiento» activado en el móvil, cambian sin animación.
- **Barra inferior:** iconos propios con texto para las 6 pestañas, la activa en oro.
- **Mensajes breves** tras cada acción, por ejemplo «Tu quinteto está listo. Capitán: Bryan Alvarez ×2».
- **Confirmación** antes de fichar, vender o cambiar el capitán.

## Pendientes

La app se puede empezar a construir sin estos puntos; se cierran a medida que lleguen.

- [ ] Plantilla del Júnior femenino (nombre, dorsal, posición) y, si se quiere historial, los puntos de los partidos ya jugados.
- [ ] Calendario del Júnior femenino.
- [ ] Saber si el acta del Júnior recoge minutos y +/-, y decidir si se compensa su desventaja en la fórmula.
- [ ] Posición de cada jugador sénior (Basquet Hero no la da).
- [ ] Fotos del Júnior femenino, que las facilita el club (Basquet Hero no tiene ese equipo).
- [ ] Comprobar cómo entran los participantes de fuera y hacer la prueba de la sesión recordada (tabla de abajo).
- [ ] Comprobar que la tarea programada puede leer Basquet Hero y escribir en la app.
- [x] Los quintetos de los demás se ven siempre en Clasificación, con capitán y posiciones, también antes del bloqueo (Quintana, 29/12). Se ve lo guardado, no el borrador.
- [ ] Administración: cuenta aparte «Admin Fantasy» (decidido el 18/12; antes eran David Quintana y Pol Roldan).
- [ ] Copiar del prototipo de Muse la última versión de nombres y fotos de cada jugador (ha habido cambios, como «Belén» y la foto de Judit Fernández).
- [x] PIN de 4 cifras (decidido).

**Prueba de la sesión recordada.** Con la app ya construida, en cada caso: abrir el enlace, registrarse con un nombre de prueba, guardar una plantilla, cerrar la app del todo y volver a abrir el enlace al día siguiente. Pasa si entra directo a Mi quinteto con la plantilla guardada. Los casos de ordenador los puede probar Claude; los de móvil, los organizadores.

| Dispositivo | Cómo se abre | Quién prueba | Resultado |
| --- | --- | --- | --- |
| iPhone | Safari | Organizadores |  |
| iPhone | Enlace en WhatsApp | Organizadores |  |
| iPhone | Enlace en Instagram | Organizadores |  |
| iPhone | Atajo en pantalla de inicio | Organizadores |  |
| Android | Chrome | Organizadores |  |
| Android | Enlace en WhatsApp | Organizadores |  |
| Android | Enlace en Instagram | Organizadores |  |
| Android | Atajo en pantalla de inicio | Organizadores |  |
| Ordenador | Chrome, Safari o Edge | Claude |  |

Si un caso falla, solo hay que volver a poner nombre y PIN: el aviso para abrir en Chrome o Safari cubre ese caso.

## Fuentes

- [Prototipo en Muse: Fantasy CB Vila-seca](https://muse.ai/s/fantasy-cb-vila-seca-para-compartir-qu6xayxyxixi8xtxo/c5y-jwfhMpfjVw4YCKMPBhEY3G_Kli5AOZ3jRIx144c)
- [Basquet Hero: CB Vila-seca, 2a Territorial masculina](https://stats.basquethero.cat/liga/2a-territorial-m-tgn-grup-02-2026-27/equipo/92379)
- [Basquet Hero: Mi Alcampo CB Vila-seca, 1a Territorial femenina](https://stats.basquethero.cat/liga/1a-territorial-f-tgn-grup-01-2026-27/equipo/93243)
- [Basquet Hero: ficha de David Quintana](https://stats.basquethero.cat/liga/2a-territorial-m-tgn-grup-02-2026-27/jugador/92379%7C%2361%7CDAVID_PALOMAR)
