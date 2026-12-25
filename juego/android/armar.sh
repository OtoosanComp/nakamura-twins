#!/bin/bash
# Arma el APK con el index.html actual, sin Gradle. Uso: ANDROID_HOME=… CLAVE=ruta/a/clave.jks CLAVE_PASE=… juego/android/armar.sh salida.apk versión número
# La clave de firma NO va en el repositorio. Para actualizar sin desinstalar hay que firmar siempre con la misma y subir el número.
set -euo pipefail
aqui=$(cd "$(dirname "$0")" && pwd); salida=$(realpath -m "$1"); version=$2; numero=$3
kit=$ANDROID_HOME/build-tools/36.0.0; base=$ANDROID_HOME/platforms/android-34/android.jar; obra=$(mktemp -d); trap 'rm -rf "$obra"' EXIT
mkdir -p "$obra/clases" "$obra/dex" "$obra/assets"; cp "$aqui/../index.html" "$obra/assets/"
"$kit/aapt2" compile --dir "$aqui/res" -o "$obra/res.zip"
"$kit/aapt2" link -o "$obra/base.apk" -I "$base" --manifest "$aqui/AndroidManifest.xml" -A "$obra/assets" --java "$obra" --min-sdk-version 28 --target-sdk-version 34 --version-code "$numero" --version-name "$version" "$obra/res.zip"
javac -Xlint:all,-options -source 11 -target 11 -classpath "$base" -d "$obra/clases" "$aqui"/src/nakamura/familytime/*.java "$obra"/nakamura/familytime/R.java
"$kit/d8" --release --min-api 28 --lib "$base" --output "$obra/dex" $(find "$obra/clases" -name '*.class')
(cd "$obra/dex" && zip -q "$obra/base.apk" classes.dex)
"$kit/zipalign" -f 4 "$obra/base.apk" "$obra/listo.apk"
"$kit/apksigner" sign --ks "$CLAVE" --ks-pass env:CLAVE_PASE --out "$salida" "$obra/listo.apk"
"$kit/apksigner" verify "$salida" && ls -la "$salida"
