# Quinteto CB Vila-seca: cómo ponerla en marcha

Son 4 pasos, en unos 30 minutos. Todo es gratis. Solo hace falta un ordenador y un correo.

| Servicio | Para qué sirve |
| --- | --- |
| **GitHub** | Guarda el código, publica la web con GitHub Pages y, cada lunes y martes, lee Basquet Hero y carga las estadísticas. |
| **Supabase** | Base de datos: participantes, plantillas, puntos y clasificación. |

Carpetas del proyecto:

- `web/`: la app que ve la gente.
- `supabase/`: los 3 archivos SQL que crean la base de datos.
- `scraper/` y `.github/workflows/`: la importación semanal desde Basquet Hero.

---

## Paso 1 · Base de datos en Supabase

1. Entra en [supabase.com](https://supabase.com) y crea una cuenta. Puedes usar «Continue with GitHub» si ya tienes GitHub.
2. Pulsa **New project**:
   - Nombre: `fantasy-cb-vilaseca`.
   - Contraseña de la base de datos: la que quieras. Guárdala.
   - Región: **Frankfurt** (Central EU).
3. Cuando termine de crearse, abre **SQL Editor** (menú izquierdo) y pulsa **New query**.
4. Copia y pega todo el contenido de `supabase/01_schema.sql` y pulsa **Run**. Tiene que decir «Success».
5. Repite el paso 4 con `supabase/02_functions.sql` y después con `supabase/03_seed.sql`, en ese orden. Cada archivo se ejecuta una sola vez.
6. Ve a **Project Settings → API** y apunta estos tres datos:
   - **Project URL**, algo como `https://abcd1234.supabase.co`.
   - La clave **anon public**. Es pública: puede ir en la web.
   - La clave **service_role**. Es secreta: no la pongas nunca en la web ni la mandes por WhatsApp.

## Paso 2 · Código en GitHub

1. Entra en [github.com](https://github.com), crea una cuenta y pulsa **New repository**.
   - Nombre: `fantasy-cb-vilaseca`.
   - Marca **Public** (GitHub Pages gratis lo necesita) y pulsa **Create repository**.
2. Pulsa **uploading an existing file**. Descomprime el zip y arrastra todo lo que hay dentro de la carpeta `fantasy-cb-vilaseca`. Pulsa **Commit changes**.
3. La carpeta `.github` suele estar oculta y no se sube arrastrando. Para crearla a mano:
   - Pulsa **Add file → Create new file**.
   - Como nombre, escribe exactamente `.github/workflows/importar-estadisticas.yml`.
   - Pega el contenido de ese mismo archivo del zip y pulsa **Commit changes**.
4. Abre `web/config.js` en GitHub y pulsa el lápiz para editarlo:
   - Cambia `https://TU-PROYECTO.supabase.co` por tu **Project URL**.
   - Cambia `PEGA-AQUI-LA-CLAVE-ANON` por la clave **anon public**.
   - Pulsa **Commit changes**.
5. Ve a **Settings → Secrets and variables → Actions → New repository secret** y crea dos secretos:
   - `SUPABASE_URL`, con tu Project URL.
   - `SUPABASE_SERVICE_KEY`, con la clave **service_role**.

## Paso 3 · Publicar la web en GitHub Pages

La Action `.github/workflows/publicar-web.yml` publica la carpeta `web/` cada vez que cambia algo en ella. Solo hay que activarla una vez, y tiene que hacerlo un **administrador del repositorio**:

1. En GitHub, abre el repositorio y ve a **Settings → Pages**.
2. En **Build and deployment → Source**, elige **GitHub Actions**.
3. Ve a la pestaña **Actions**, elige **Publicar web → Run workflow** y espera a que salga en verde.
4. La app queda en `https://<usuario>.github.io/<repositorio>/`. La nuestra: `https://fantasy-cbv.github.io/fantasycbv/`.

Con el plan gratuito de GitHub, Pages solo funciona si el repositorio es **público**. Cualquiera podrá ver el código, pero no los datos privados: los PIN y los participantes están protegidos en Supabase.

## Paso 4 · Probar la importación y entrar

1. En GitHub, abre la pestaña **Actions**. Si te lo pide, pulsa el botón verde para activarla.
2. Elige **Importar estadísticas de Basquet Hero → Run workflow**. En un minuto tiene que salir en verde. Si sale en rojo, abre el registro y mira el mensaje del final.
3. Abre la app y registra la cuenta de administrador con el nombre exacto **Admin Fantasy** y un PIN que solo sepáis los organizadores. Esa cuenta no juega ni sale en la clasificación: solo sirve para el panel **Admin**. Cada uno juega con su propia cuenta normal.
4. Pasad el enlace por el grupo.

---

## Cada semana

| Cuándo | Qué pasa | Quién |
| --- | --- | --- |
| Cada día a las 12:00 | Cambia el mercado de 7 jugadores. | Automático |
| 12 h antes del primer partido | Se guarda la foto de cada quinteto, que es la que puntúa. Los cambios que se hagan después valen para la jornada siguiente. | Automático |
| Lunes y martes, 8:00 | Se cargan las estadísticas sénior de Basquet Hero. | Automático |
| Después de los partidos | Meter los puntos del Júnior en **Admin → Estadísticas a mano**. | Administradores |
| Con todo cargado | **Admin → Jornadas y puntos → Puntuar jornada**. Paga los premios y actualiza la clasificación. | Administradores |

## Primeras tareas de los administradores

- **Posiciones:** en **Admin → Jugadores y fotos**, poned la posición de cada jugador (base, escolta, alero, ala-pívot, pívot). Mientras no las tengan todos, el reparto inicial es al azar sin mirar posiciones.
- **Fotos:** en la misma pantalla, pulsad **Editar** en cada jugador y subid la foto desde el móvil. Se recorta y se reduce sola.
- **Júnior:**
  - En **Jugadores y fotos → Añadir jugador**, elegid el equipo «Júnior F» y añadid cada jugadora.
  - En **Calendario**, cread sus partidos.
  - Cada jornada, meted sus estadísticas en **Estadísticas a mano**.
- **Jugadores que también participan:** en **Participantes**, comprobad que cada uno está vinculado a su ficha. Así se aplica «nadie puede tenerse a sí mismo». Si se apunta con el mismo nombre que su ficha, se vincula solo.
- **PIN olvidado:** en **Participantes**, escribid un PIN nuevo y pulsad **Cambiar PIN**.

## Prueba de la sesión recordada

En cada caso: abrid el enlace, apuntaos con un nombre de prueba, guardad una plantilla, cerrad la app del todo y volved a abrirla al día siguiente. Pasa si entra directo a «Mi quinteto».

| Dispositivo | Cómo se abre | Resultado |
| --- | --- | --- |
| iPhone | Safari | |
| iPhone | Enlace en WhatsApp | |
| iPhone | Enlace en Instagram | |
| iPhone | Atajo en pantalla de inicio | |
| Android | Chrome | |
| Android | Enlace en WhatsApp | |
| Android | Enlace en Instagram | |
| Android | Atajo en pantalla de inicio | |

Si un caso falla, no se pierde nada: basta con volver a poner nombre y PIN.

Los participantes de prueba se pueden borrar desde Supabase → **Table Editor → participants**.

## Nueva temporada

Las direcciones de los equipos en Basquet Hero cambian cada temporada. Actualizadlas en `scraper/config.json`.
