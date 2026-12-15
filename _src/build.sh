#!/bin/sh
# Bundles the 3D hero with three.js into assets/hero-scene.js. Run from the site folder: sh _src/build.sh
set -e
cd "$(dirname "$0")" && npm install --silent && cd ..
cp _src/hero-3d.js assets/hero-3d.js
_src/node_modules/.bin/esbuild _src/hero-scene.src.js --bundle --minify --format=esm --target=es2020 --outfile=assets/hero-scene.js
