# Estudio de la economía (Marc, 20/12/2026)

Hecho con los datos reales de la liga a 20/12: 28 jugadores sénior y sus partidos de Basquet Hero.
**Aplicada el 21/12/2026 (aprobada por Quintana y Pol), sin la venta al 90 %.** Ojo: los precios de ejemplo de abajo salen de la media de toda la temporada; la app usa los últimos 5 partidos, como dice la propuesta, así que hoy da Álvaro 9,1 M, Paula 7,8 M, Laia 7,3 M y Pol 6,8 M.

## Cómo funciona ahora

- Saldo inicial: 20 M. Premio: 60.000 € por punto del quinteto.
- Valor de un jugador = 3,5 M + 0,14 M por cada punto que lleva **en toda la temporada**.
- Precios de hoy: de 2,8 M (Lidia Garcia) a 12,7 M (Álvaro Hernández). La mitad vale menos de 5,7 M.

## Qué falla

1. **El precio mide cuánto ha jugado, no lo bueno que es.** Como suma los puntos de toda la temporada, solo puede subir mientras juegue. Valentin Claret hizo 11,5 puntos en su único partido y vale 5,1 M; Martina Fuentes, con 1 punto de media en 8 partidos, vale 4,6 M.
2. **A final de temporada los precios se disparan.** Con 22 partidos, Álvaro valdría 32,5 M, Pol 30,1 M y Laia 25,1 M, y un jugador normal 13,7 M. Con premios de 1,3 M por jornada, quien no tenga ya a los buenos no podrá ficharlos nunca.
3. **Revalorizar da más que jugar bien.** Un quinteto normal hace unos 22 puntos por jornada: 1,3 M de premio. Pero sus jugadores suben de valor unos 2,2 M esa misma jornada, que se cobran al venderlos. Lo que más rinde es fichar a cualquiera que vaya a jugar y revenderlo, no acertar el quinteto.
4. **El tope del quinteto inicial no hace nada.** Está en 60 M, y los 5 jugadores más caros juntos suman 56 M. Como el reparto es al azar, unos empiezan con 20 M de equipo y otros con 35 M.

## Propuesta

| Ajuste | Ahora | Propuesta |
| --- | --- | --- |
| Valor de un jugador | 3,5 M + 0,14 M por punto de temporada | **1 M + 0,8 M por punto de media de sus últimos 5 partidos** |
| Valor mínimo y máximo | 0,5 M, sin máximo | 0,5 M y 10 M |
| Con menos de 3 partidos | — | los que faltan cuentan como 3 puntos (lo normal en la liga) |
| Saldo inicial | 20 M | 10 M |
| Tope del quinteto inicial | 60 M | 25 M |
| Premio por punto | 60.000 € | igual |

Con la propuesta, los precios de hoy quedarían así: Álvaro 8,5 M, Pol 7,9 M, Laia 6,6 M, un jugador normal unos 3,2 M y uno con media negativa 0,5 M. Y se mantendrían toda la temporada.

**Qué se gana:**
- El precio dice lo bueno que es cada uno **ahora**: sube cuando está en racha y baja cuando no. Fichar barato a quien empieza a jugar bien pasa a ser una decisión, no algo automático.
- Un buen fichaje cuesta lo que se gana en 5 o 6 jornadas de premio, toda la temporada.
- Nadie se queda descolgado por llegar tarde.

**Opcional:** vender al 90 % del valor, para que no salga gratis entrar y salir del mismo jugador.

## Qué haría falta para aplicarlo

- Cambiar `player_stats` en `supabase/01_schema.sql` y los ajustes de `settings`.
- Los valores mínimo y máximo y los 5 partidos, como ajustes editables desde el panel.
- Hacerlo antes de que se apunte la gente: cambiar los precios con equipos ya hechos cambia el dinero de todos de golpe.
