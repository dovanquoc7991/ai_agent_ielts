# QA helper for API checks (sourced). Usage: call JAR METHOD PATH [json-body]  -> prints "STATUS" line then headers/body files
B=http://localhost:8000
O=http://localhost:5173
OUT=${QA_DIR:-/tmp/qa_s3}
csrf() { # JAR
  curl -s -o /dev/null -c "$1" -b "$1" -H "Origin: $O" -H "Referer: $O/" -H 'Accept: application/json' $B/sanctum/csrf-cookie
}
xsrf() { grep XSRF-TOKEN "$1" | awk '{print $7}' | sed 's/%3D/=/g;s/%2F/\//g;s/%2B/+/g;s/%3d/=/g'; }
# call JAR METHOD PATH [body]; sets CODE, BODY, HDRS
call() {
  local jar=$1 m=$2 p=$3 d=$4
  local tok; tok=$(xsrf "$jar")
  local args=(-s -m 30 -D "$OUT/h.txt" -o "$OUT/b.txt" -w '%{http_code}' -c "$jar" -b "$jar" -X "$m" -H "Origin: $O" -H "Referer: $O/" -H 'Accept: application/json' -H "X-XSRF-TOKEN: $tok")
  [ -n "$d" ] && args+=(-H 'Content-Type: application/json' --data "$d")
  CODE=$(curl "${args[@]}" "$B$p")
  BODY=$(cat "$OUT/b.txt"); HDRS=$(tr -d '\r' < "$OUT/h.txt")
  echo "[$m $p] -> $CODE $BODY" | cut -c1-600
}
logmail() { grep -c . "$OUT/server.log" >/dev/null; }
