#!/bin/sh
# Puts the two tab videos side by side and makes docs/assets/demo.gif.
set -eu
set -- demo/out/left.webm demo/out/right.webm
ffmpeg -loglevel error -y -i "$1" -i "$2" -filter_complex "[0:v]pad=iw+8:ih:0:0:color=0x0e0a0c[l];[l][1:v]hstack=inputs=2,fps=10,scale=960:-1:flags=lanczos,split[s0][s1];[s0]palettegen=max_colors=64[p];[s1][p]paletteuse=dither=bayer:bayer_scale=4" demo/demo.gif
ffmpeg -loglevel error -y -i "$1" -i "$2" -filter_complex "[0:v]pad=iw+8:ih:0:0:color=0x0e0a0c[l];[l][1:v]hstack=inputs=2" -c:v libx264 -pix_fmt yuv420p demo/demo.mp4
ls -lh demo/demo.gif demo/demo.mp4
