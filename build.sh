#!/bin/sh
# Compile the React component and Tailwind sheet, then inline everything
# into a single index.html. Requires `npm install` first.
set -e
mkdir -p dist
./node_modules/.bin/esbuild src/main.jsx \
  --bundle --minify --format=iife --jsx=automatic \
  --define:process.env.NODE_ENV='"production"' \
  --outfile=dist/app.js --loader:.jsx=jsx
./node_modules/.bin/tailwindcss -c tailwind.config.js -i src/index.css -o dist/tw.css --minify
node assemble.mjs
