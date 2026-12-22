-- =====================================================================
-- Fantasy CB Vila-seca · «¿Eres tú?» también con el apellido a medias (Marc, 22/12/2026)
-- Marc se registró como «Marc Bi» y no le preguntó si era Marc Biesa, así que el reparto le
-- pudo dar su propia ficha. Ahora, si el nombre coincide y el apellido escrito es el principio
-- de uno de los suyos (2 letras o más), la web pregunta «¿Eres tú?».
-- Para una base ya creada: ejecutar después de 01 a 08. Es la misma función que hay en 02.
-- =====================================================================
-- Parecido entre un nombre escrito (w) y el de un jugador (a), ya normalizados y en palabras:
-- 4 = idéntico; 3 = mismo nombre y algún apellido (con una letra de margen);
-- 2 = ha escrito una sola palabra y es uno de sus apellidos («Quintana», «Barba»);
-- 1 = mismo nombre y el apellido escrito a medias («Marc Bi» → Marc Biesa; Marc, 22/12); 0 = no es él.
-- Si escribe nombre y apellido, coincidir solo en uno de los dos no cuenta (Pau Garcia ≠ Laia Garcia).
create or replace function name_score(a text[], w text[]) returns int
language sql immutable set search_path = public, extensions as $$
  select case
    when a = w then 4
    when cardinality(a) > 1 and cardinality(w) > 1 and word_close(a[1], w[1])
         and exists (select 1 from unnest(a[2:]) x, unnest(w[2:]) y where word_close(x, y)) then 3
    when cardinality(a) > 1 and cardinality(w) = 1 and length(w[1]) >= 3
         and exists (select 1 from unnest(a[2:]) x where word_close(x, w[1])) then 2
    when cardinality(a) > 1 and cardinality(w) > 1 and word_close(a[1], w[1])
         and exists (select 1 from unnest(a[2:]) x, unnest(w[2:]) y
                      where length(y) >= 2 and left(x, length(y)) = y) then 1
    else 0 end
$$;
