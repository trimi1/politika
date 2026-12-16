#!/bin/sh
set -eu

: "${POLITIKA_API_URL:=http://localhost:8080/api/countries}"
export POLITIKA_API_URL

envsubst '${POLITIKA_API_URL}' \
  < /usr/share/nginx/html/config.template.js \
  > /usr/share/nginx/html/config.js
