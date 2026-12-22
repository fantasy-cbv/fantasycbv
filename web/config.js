// Datos de Supabase que usa la web. Las claves «anon» son públicas y pueden ir aquí;
// NUNCA pongas aquí la clave «service_role».
//
// Hay dos bases de datos:
// - REAL (proyecto fantasy-cb-vilaseca): la liga de verdad. La usa la web publicada.
// - PRUEBAS (proyecto fantasy-cbv-pruebas): para probar sin tocar la liga. La usa la web
//   cuando se abre en el propio ordenador (localhost). Para probar contra la real en local,
//   añade ?bd=real a la dirección. Y para ver la de pruebas en la web publicada, ?bd=pruebas.
(function () {
  var REAL = {
    SUPABASE_URL: 'https://fblbmhtzrnucpdkdckzq.supabase.co',
    SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZibGJtaHR6cm51Y3Bka2Rja3pxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc1OTYzMDksImV4cCI6MjExMzE3MjMwOX0.9sLK7TKuBRYR2xO2qJ1E2YaC7rQMvfZ-63euthPUVGw',
  };
  var PRUEBAS = {
    SUPABASE_URL: 'https://rwqqacrkqacpxpapvlpe.supabase.co',
    SUPABASE_ANON_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJ3cXFhY3JrcWFjcHhwYXB2bHBlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc2MTQzMjYsImV4cCI6MjExMzE5MDMyNn0.wAEeZ__QZq8TVXq-jBQ5eCA0RjmRbZ8wdxbidIwGC0c',
    PRUEBAS: true,
  };
  var local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  var forzarReal = /[?&]bd=real\b/.test(location.search);
  var forzarPruebas = /[?&]bd=pruebas\b/.test(location.search);
  window.FANTASY_CONFIG = forzarPruebas || (local && !forzarReal) ? PRUEBAS : REAL;
})();