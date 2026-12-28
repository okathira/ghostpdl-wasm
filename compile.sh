#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/ghostpdl"
if [[ ! -f autogen.sh ]]; then
  echo "Initialize GhostPDL with git submodule update --init first." >&2
  exit 1
fi

# GhostPDL's mkromfs uses this timestamp for embedded filesystem entries.
if [[ ! -v SOURCE_DATE_EPOCH ]]; then
  revision_date=$(sed -n '/^[[:space:]]*GS_REVISIONDATE[[:space:]]*=/ {
    s/^[^=]*=[[:space:]]*//
    s/[[:space:]]*$//
    p
  }' base/version.mak)
  if [[ ! "$revision_date" =~ ^[0-9]{8}$ ]] ||
    ! SOURCE_DATE_EPOCH=$(date -u -d "${revision_date:0:4}-${revision_date:4:2}-${revision_date:6:2}T00:00:00Z" +%s); then
    echo "Invalid GS_REVISIONDATE in base/version.mak (expected a valid YYYYMMDD date)." >&2
    exit 1
  fi
fi
# mkromfs treats zero as a request for the current time.
if [[ ! "$SOURCE_DATE_EPOCH" =~ ^0*[1-9][0-9]*$ ]] ||
  ! date -u -d "@$SOURCE_DATE_EPOCH" +%s >/dev/null; then
  echo "Invalid SOURCE_DATE_EPOCH (expected positive Unix seconds)." >&2
  exit 1
fi
export SOURCE_DATE_EPOCH

emcc --version

if [[ -f Makefile ]]; then
  make distclean
fi

# Docker builds can generate configure before entering the SDK container.
if [[ ! -x configure || configure.ac -nt configure ]]; then
  NOCONFIGURE=1 ./autogen.sh
fi

BINARYEN_EXTRA_PASSES="${BINARYEN_EXTRA_PASSES:---strip-debug,--strip-producers,--dce,--remove-unused-module-elements,--vacuum,--converge}"
CLOSURE_MODE="${CLOSURE_MODE:-${CLOSURE_MODE_DEFAULT:-1}}"
EM_OPT_FLAGS="${EM_OPT_FLAGS:--Os -g0 -flto -ffunction-sections -fdata-sections}"
EM_LD_FLAGS="${EM_LD_FLAGS:--sFILESYSTEM=1 -sEXPORTED_RUNTIME_METHODS=FS,callMain -sMODULARIZE=1 -sEXPORT_ES6=1 -sINVOKE_RUN=0 -sALLOW_MEMORY_GROWTH=1}"
# This setting replaces the SDK defaults. Preserve the 7.0.5 list and
# accept preloaded bytes and the legacy filesystem initialization switch.
incoming_api="ENVIRONMENT,arguments,canvas,dynamicLibraries,elementPointerLock,instantiateWasm,locateFile"
incoming_api+=",monitorRunDependencies,noExitRuntime,noInitialRun,onAbort,onExit,onRuntimeInitialized,postRun"
incoming_api+=",preInit,preRun,print,printErr,setStatus,statusMessage,stderr,stdin,stdout,thisProgram,wasm,websocket"
incoming_api+=",wasmBinary,noFSInit"
if [[ "$EM_LD_FLAGS" != *INCOMING_MODULE_JS_API* ]]; then
  EM_LD_FLAGS+=" -sINCOMING_MODULE_JS_API=$incoming_api"
fi
EM_LD_FLAGS+=" -sBINARYEN_EXTRA_PASSES=${BINARYEN_EXTRA_PASSES}"
if [[ "$CLOSURE_MODE" != 0 ]]; then
  EM_LD_FLAGS+=" --closure $CLOSURE_MODE"
fi

configure_flags=(
  --disable-contrib --disable-cups --disable-dbus --disable-fontconfig --disable-gtk
  --without-libpaper --without-libidn --without-pdftoraster --without-ijs --without-x
  "--with-drivers=${GS_SELECTED_DRIVERS:-BMP,JPEG,PNG,PS,TIFF}"
)
if [[ -n "${GS_CONFIGURE_FLAGS:-}" ]]; then
  read -r -a configure_flags <<< "$GS_CONFIGURE_FLAGS"
fi

emconfigure ./configure \
  --host="$(emcc -dumpmachine)" \
  --build="$(./config.guess)" \
  "${configure_flags[@]}" \
  CFLAGS="$EM_OPT_FLAGS" \
  CXXFLAGS="$EM_OPT_FLAGS" \
  LDFLAGS="$EM_OPT_FLAGS $EM_LD_FLAGS"

# The default target also links the standalone PCL, XPS, PDF and PDL executables.
emmake make -j"$(nproc)" gs

for file in bin/gs bin/gs.wasm; do
  if [[ ! -s "$file" ]]; then
    echo "Missing or empty build output: $file" >&2
    exit 1
  fi
done
mkdir -p ../dist
cp bin/gs ../dist/gs.js
cp bin/gs.wasm ../dist/gs.wasm
