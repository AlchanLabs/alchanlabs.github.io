#!/bin/zsh
# 3D 전시관 화면을 한 파일로 묶는다. three.js 와 esbuild 는 이 맥에 이미 있는 것을 쓴다(새로 받지 않음).
set -e; cd "$(dirname "$0")"; D="/Volumes/alchan Dev/Projects/developer"
T="$D/Projects/logo_intro_3d/node_modules"; E="$D/remotion/node_modules/esbuild/bin/esbuild"; G=../../gallery
NODE_PATH="$T" "$E" walk.mjs --bundle --minify --format=iife --target=es2020,safari15 --legal-comments=none --define:import.meta.url=document.baseURI --banner:js='/* AlchanLabs 3D 전시관. 원본: _tools/gallery-walk. three.js (MIT, https://threejs.org) 포함. */' --outfile=$G/walk.js
mkdir -p $G/lib; cp "$T/three/examples/jsm/libs/draco/gltf/"{draco_wasm_wrapper.js,draco_decoder.wasm} $G/lib/; cp "$T/three/LICENSE" $G/lib/three-LICENSE.txt
