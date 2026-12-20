#!/bin/sh
set -eu

# 无第三方运行时依赖：直接内联打包运行时文件与静态资源
rm -rf dist
mkdir -p dist
cp server.js package.json dist/
cp -R lib dist/lib
cp -R public dist/public
cp run.sh dist/run.sh
chmod 755 dist/run.sh

test -f dist/server.js
test -f dist/run.sh
test -f dist/public/assets/app.css
test -f dist/public/assets/app.js
test -f dist/lib/store.js
