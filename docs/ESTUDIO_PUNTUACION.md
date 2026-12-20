# Estudio de la puntuación (Marc, 21/12/2026)

Hecho con los 164 partidos reales de la temporada (81 del sénior masculino y 83 del femenino), leídos de Basquet Hero.
**Aplicada el 21/12/2026 (aprobada por Quintana y Pol) con dos cambios:** el eliminado por 5 faltas sigue en −2, y los tiros libres fallados restan −0,5 por cada 2 (1 fallado no resta, 3 restan −0,5, 4 restan −1) en vez de −0,25 cada uno. El umbral de estrella sube a 7,5. Con esos cambios: masculino 4,7 → 5,6, femenino 2,4 → 3,5 y 15 partidos en negativo. El Júnior, sin minutos, cobra siempre la victoria entera (+2).

## Qué da puntos ahora (media por partido)

| Concepto | Regla | Sénior M | Sénior F |
| --- | --- | ---: | ---: |
| Puntos anotados | +0,5 por punto | +3,36 | +2,34 |
| Triples (extra) | +0,5 por triple | +0,40 | +0,25 |
| Tiros libres fallados | −0,5 cada uno | −0,52 | −0,53 |
| Faltas | −0,5 cada una | −0,96 | −0,93 |
| Eliminado por 5 faltas | −2 | −0,02 | −0,17 |
| +/- | +1 por cada 10 | +0,16 | −0,67 |
| Haber jugado | +1 | +1,00 | +1,00 |
| Más de 20 minutos | +1 | +0,49 | +0,49 |
| Victoria | +2 | +0,72 | +0,72 |
| **Total** | | **4,62** | **2,51** |

## Lo que funciona

- **Es coherente:** la puntuación coincide en un 92 % con la nota que da Basquet Hero a cada partido. Quien juega bien suma y quien juega mal no.
- **Se entiende:** casi todo sale de anotar, y cualquiera puede comprobar sus puntos en el desglose.
- **La diferencia entre equipos no es un problema:** el femenino suma menos (2,5 frente a 4,6), pero con la economía nueva el precio sale de la media, así que sus jugadoras son más baratas y sale igual de a cuenta ficharlas.

## Lo que falla

1. **Las faltas castigan demasiado.** Restan casi 1 punto por partido de media, lo mismo que da haber jugado. Hacer 2 o 3 faltas es lo normal: solo 26 de los 164 partidos acaban con 4 o 5. Salen perjudicadas justo las que defienden: Paula Ruiz pierde 2,1 puntos por partido por faltas, Claudia Estébanez 1,9 e Irene Mora 1,7. Quien hace 5 faltas pierde 4,5 de golpe (2,5 por las faltas y 2 por la eliminación).
2. **El tiro libre fallado pesa más que el tiro de campo fallado.** El tiro de campo fallado no resta, porque el acta no lo recoge. El tiro libre fallado sí, y a −0,5, igual que vale un punto. Así sale perjudicado quien penetra y recibe faltas.
3. **La victoria vale lo mismo con 3 minutos que con 35.** En 8 partidos alguien jugó menos de 10 minutos, ganó y sacó 3 o 4 puntos sin hacer nada: más que la mitad de los partidos de la liga.
4. **El +/- depende de la suerte.** Va de −36 a +37, o sea de −4 a +4 puntos, y lo decide sobre todo el resultado del equipo. Al femenino le resta 0,7 puntos por partido de media.
5. **Muchos negativos:** 34 de los 164 partidos acaban por debajo de 0, casi siempre por faltas y tiros libres, no por jugar mal.
6. **Sin rebotes ni asistencias.** Las actas de estas categorías no los recogen. No tiene arreglo, pero explica por qué un pívot que no anota apenas suma.

## Propuesta

| Concepto | Ahora | Propuesta |
| --- | --- | --- |
| Faltas | −0,5 cada una | **−0,5 a partir de la 3.ª** (las dos primeras no restan) |
| Eliminado por 5 faltas | −2 | **−1** |
| Tiro libre fallado | −0,5 | **−0,25** |
| Victoria | +2 | **+2 con 10 minutos o más; +1 con menos** |
| +/- | +1 por cada 10 | **igual, pero como mucho +2 o −2** |
| Lo demás | | igual |

**Qué cambia con los partidos de esta temporada:**
- Media por partido: el masculino pasa de 4,6 a 5,5 y el femenino de 2,5 a 3,6. Se acercan.
- Partidos en negativo: de 34 a 15.
- Coincidencia con la nota de Basquet Hero: del 92 % al 95 %.
- Quien más sube: las que defienden y hacen faltas (Claudia Estébanez +2,5 por partido, Irene Mora +1,9, Paula Ruiz +1,8, Tom Diaz +1,6). Casi nadie baja.

**Ojo si se aplica:**
- Las medias suben, así que suben un poco los precios (por la economía nueva) y hay más estrellas. Habría que subir el umbral de estrella de 6,5 a unos 7,5.
- Aplicarlo antes de puntuar la primera jornada; las ya puntuadas no se recalculan.
- No basta con cambiar los pesos del panel: «a partir de la 3.ª falta», «victoria según minutos» y el tope del +/- necesitan cambiar `calc_points` en `supabase/01_schema.sql`, el desglose de `web/app.js` y las reglas que se ven en la web.
- El Júnior no lleva +/- ni minutos: con la regla de la victoria sin minutos, se le daría siempre +2.
