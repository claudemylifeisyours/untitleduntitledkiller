#!/usr/bin/env bash
# Builds the converter's audio-only FFmpeg for WebAssembly (desktop/app/lib/ffmpeg-audio.js + .wasm).
# LGPL only: FFmpeg without --enable-gpl / --enable-nonfree, LAME (LGPL) for MP3, libvorbis/libogg/libopus (BSD).
# No video encoders, no GPL parts. Single thread, so it needs no special page headers.
# Usage: W=/some/empty/dir bash desktop/tools/ffmpeg-wasm/build.sh   (needs git, cmake, make; installs emsdk into $W)
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; OUT="$HERE/../../app/lib"; W="${W:-$HOME/ffmpeg-wasm-build}"; mkdir -p "$W"; cd "$W"
EMSDK_VER=3.1.74 FFMPEG_TAG=n5.1.6
[ -d emsdk ] || git clone -q --depth 1 https://github.com/emscripten-core/emsdk
(cd emsdk && ./emsdk install $EMSDK_VER >/dev/null && ./emsdk activate $EMSDK_VER >/dev/null)
source emsdk/emsdk_env.sh >/dev/null 2>&1
[ -d ffmpeg ] || git clone -q --depth 1 -b $FFMPEG_TAG https://github.com/FFmpeg/FFmpeg ffmpeg
[ -d lame ] || git clone -q https://github.com/ffmpegwasm/lame lame   # LAME 3.100
[ -d ogg ] || git clone -q --depth 1 -b v1.3.5 https://github.com/xiph/ogg ogg
[ -d vorbis ] || git clone -q --depth 1 -b v1.3.7 https://github.com/xiph/vorbis vorbis
[ -d opus ] || git clone -q --depth 1 -b v1.5.2 https://github.com/xiph/opus opus
P="$W/prefix"; mkdir -p "$P"; CF="-O3"; export PKG_CONFIG_PATH="$P/lib/pkgconfig" EM_PKG_CONFIG_PATH="$P/lib/pkgconfig"
cm() { rm -rf "$1/b"; emcmake cmake -S "$1" -B "$1/b" -DCMAKE_INSTALL_PREFIX="$P" -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF -DCMAKE_C_FLAGS="$CF" "${@:2}" >/dev/null && cmake --build "$1/b" -j"$(nproc)" >/dev/null && cmake --install "$1/b" >/dev/null; }
[ -f "$P/lib/libogg.a" ] || cm ogg -DINSTALL_DOCS=OFF
[ -f "$P/lib/libvorbisenc.a" ] || cm vorbis -DOGG_INCLUDE_DIR="$P/include" -DOGG_LIBRARY="$P/lib/libogg.a"
[ -f "$P/lib/libopus.a" ] || cm opus -DOPUS_BUILD_PROGRAMS=OFF -DOPUS_BUILD_TESTING=OFF -DOPUS_STACK_PROTECTOR=OFF -DOPUS_FORTIFY_SOURCE=OFF
[ -f "$P/lib/libmp3lame.a" ] || (cd lame && emconfigure ./configure --host=i686-linux --prefix="$P" --disable-shared --enable-static --disable-frontend --disable-decoder --disable-gtktest CFLAGS="$CF" >/dev/null && emmake make -j"$(nproc)" >/dev/null && emmake make install >/dev/null)
DEMUX="wav w64 aiff mp3 flac ogg mov matroska avi asf aac ac3 eac3 dts truehd mlp caf au amr ape wv tta dsf mpegts mpegps flv xwma image2 image_jpeg_pipe image_png_pipe"
DEC="pcm_s8 pcm_u8 pcm_s16le pcm_s16be pcm_s24le pcm_s24be pcm_s32le pcm_s32be pcm_f32le pcm_f32be pcm_f64le pcm_f64be pcm_alaw pcm_mulaw pcm_s16le_planar adpcm_ms adpcm_ima_wav mp1 mp1float mp2 mp2float mp3 mp3float aac aac_fixed aac_latm alac flac vorbis opus wmav1 wmav2 wmapro wmalossless wmavoice ac3 eac3 dca truehd mlp ape wavpack tta amrnb amrwb gsm gsm_ms dsd_lsbf dsd_msbf dsd_lsbf_planar dsd_msbf_planar mjpeg"   # mjpeg: only to read a cover picture's size, so it can be copied
ENC="pcm_s16le pcm_s24le pcm_s16be pcm_s24be flac aac alac libmp3lame libvorbis libopus"
MUX="wav aiff mp3 flac ipod mp4 mov ogg opus null"
PARSE="aac aac_latm ac3 flac mpegaudio opus vorbis dca mlp gsm mjpeg png"
FIL="abuffer abuffersink aformat anull aresample atrim null buffer buffersink format trim"
en() { local k=$1; shift; for x in "$@"; do printf -- "--enable-%s=%s " "$k" "$x"; done; }
cd ffmpeg
if [ ! -f libavcodec/libavcodec.a ]; then
emconfigure ./configure --target-os=none --arch=x86_32 --enable-cross-compile --cc=emcc --cxx=em++ --ar=emar --ranlib=emranlib --nm=emnm \
  --disable-asm --disable-x86asm --disable-inline-asm --disable-stripping --disable-doc --disable-debug --disable-runtime-cpudetect --disable-autodetect \
  --disable-network --disable-pthreads --disable-w32threads --disable-os2threads --disable-everything --disable-programs --enable-ffmpeg \
  --disable-avdevice --disable-postproc --enable-swresample --enable-protocol=file --enable-protocol=pipe --enable-bsf=aac_adtstoasc --enable-bsf=null \
  $(en demuxer $DEMUX) $(en decoder $DEC) $(en encoder $ENC) $(en muxer $MUX) $(en parser $PARSE) $(en filter $FIL) \
  --enable-libmp3lame --enable-libvorbis --enable-libopus --extra-cflags="$CF -I$P/include" --extra-ldflags="-L$P/lib" --pkg-config-flags="--static" >/dev/null
grep -q 'CONFIG_GPL 0' config.h && grep -q 'CONFIG_NONFREE 0' config.h || { echo "Not an LGPL build" >&2; exit 1; }
emmake make -j"$(nproc)" >/dev/null || true   # links the native ffmpeg binary at the end, which is not used; the libraries and fftools objects are
fi
for f in libavcodec/libavcodec.a libavformat/libavformat.a libavfilter/libavfilter.a fftools/ffmpeg.o; do [ -f "$f" ] || { echo "missing $f" >&2; exit 1; }; done
emcc -O3 fftools/ffmpeg*.o fftools/cmdutils.o fftools/opt_common.o \
  libavfilter/libavfilter.a libavformat/libavformat.a libavcodec/libavcodec.a libswresample/libswresample.a libswscale/libswscale.a libavutil/libavutil.a \
  -L"$P/lib" -lmp3lame -lvorbisenc -lvorbis -logg -lopus -lworkerfs.js \
  -sMODULARIZE=1 -sEXPORT_NAME=createFFmpegAudio -sINVOKE_RUN=0 -sEXIT_RUNTIME=1 -sENVIRONMENT=worker -sALLOW_MEMORY_GROWTH=1 -sMAXIMUM_MEMORY=4GB \
  -sSTACK_SIZE=5MB -sEXPORTED_RUNTIME_METHODS=callMain,FS,WORKERFS -sFILESYSTEM=1 -o "$W/ffmpeg-audio.js"
mkdir -p "$OUT"
{ echo "/* Compass Music Player converter: FFmpeg $FFMPEG_TAG (LGPL 2.1+) built for WebAssembly by desktop/tools/ffmpeg-wasm/build.sh. Licenses: lib/ffmpeg-audio-LICENSE.txt */"; cat "$W/ffmpeg-audio.js"; echo; cat "$HERE/worker.js"; } > "$OUT/ffmpeg-audio.js"
cp "$W/ffmpeg-audio.wasm" "$OUT/ffmpeg-audio.wasm"
ls -l "$OUT/ffmpeg-audio.js" "$OUT/ffmpeg-audio.wasm"
