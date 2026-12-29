#!/bin/bash
# Lo ejecuta Cloudflare Pages antes de publicar la carpeta web/ (Build command: bash publicar.sh · Output: web).
# Hace lo mismo que el paso «Marcar la versión» de .github/workflows/publicar-web.yml: cada publicación lleva
# su versión, los móviles piden los archivos nuevos y la app se recarga sola si hay una más nueva (version.txt).
set -e
V="${CF_PAGES_COMMIT_SHA:-$(git rev-parse HEAD)}"; V="${V:0:7}"
sed -i -e "s|src=\"app.js\"|src=\"app.js?v=$V\"|" -e "s|src=\"config.js\"|src=\"config.js?v=$V\"|" -e "s|href=\"styles.css\"|href=\"styles.css?v=$V\"|" -e "s|content=\"dev\"|content=\"$V\"|" web/index.html
echo "$V" > web/version.txt
echo "Versión $V lista"
