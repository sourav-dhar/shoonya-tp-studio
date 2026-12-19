#!/bin/bash
# A stand-in for `gh` in the publish.sh tests (copied to a directory first on PATH). State lives in $FAKE_GH_STATE:
#   releases.json (array), assets/<id> (stored bytes), tags (lines "<tag> <sha>"), latest (a tag), gh.log (every call).
# It answers only the calls publish.sh makes; any other call exits 9. Switches (environment):
#   FAKE_GH_DROP_ASSET=1     the upload loses the last file     FAKE_GH_CORRUPT_ASSET=1  the stored copy gets an extra byte
#   FAKE_GH_PATCH_FAIL=1     the publishing PATCH fails         FAKE_GH_PATCH_LIES=1     the PATCH succeeds but the release is not made latest
#   FAKE_GH_PATCH_THEN_ERROR=1  the PATCH is applied, then the call reports an error (a lost response)
#   FAKE_GH_TAG_WRONG=1      the tag of a published release points at another commit
#   FAKE_GH_PRERELEASE=1     the draft is created as a prerelease
set -u
S="${FAKE_GH_STATE:?}"
mkdir -p "$S/assets"
[ -f "$S/releases.json" ] || echo '[]' > "$S/releases.json"
[ -f "$S/tags" ] || : > "$S/tags"
echo "$*" >> "$S/gh.log"
args=("$@")
jqf=""
for ((i = 0; i < ${#args[@]}; i++)); do
  [ "${args[i]}" = "--jq" ] && jqf="${args[i + 1]}"
done
out() { if [ -n "$jqf" ]; then jq -r "$jqf"; else cat; fi; }
next_id() {
  local n
  n="$(cat "$S/counter" 2>/dev/null || echo 500)"
  echo $((n + 1)) > "$S/counter"
  echo "$n"
}
find_release() { jq -c --argjson id "$1" '.[] | select(.id == $id)' "$S/releases.json"; }

if [ "${args[0]:-}" = release ] && [ "${args[1]:-}" = create ]; then
  tag="${args[2]}"
  draft=false target="" files=()
  for ((i = 3; i < ${#args[@]}; i++)); do
    case "${args[i]}" in
      --draft) draft=true ;;
      --repo | --title | --notes) i=$((i + 1)) ;;
      --target) target="${args[i + 1]}"; i=$((i + 1)) ;;
      --*) echo "fake gh: unexpected flag ${args[i]}" >&2; exit 9 ;;
      *) files+=("${args[i]}") ;;
    esac
  done
  [ -z "${FAKE_GH_DROP_ASSET:-}" ] || unset 'files[${#files[@]}-1]'
  rid="$(next_id)"
  assets='[]'
  for f in "${files[@]}"; do
    aid="$(next_id)"
    cp "$f" "$S/assets/$aid"
    [ -z "${FAKE_GH_CORRUPT_ASSET:-}" ] || printf x >> "$S/assets/$aid"
    assets="$(jq -c --argjson aid "$aid" --arg n "$(basename "$f")" '. + [{id: $aid, name: $n, state: "uploaded"}]' <<<"$assets")"
  done
  jq --argjson id "$rid" --arg tag "$tag" --argjson draft "$draft" --arg target "$target" --argjson assets "$assets" \
    '. + [{id: $id, tag_name: $tag, draft: $draft, prerelease: $pre, target_commitish: $target, assets: $assets}]' \
    --argjson pre "$([ -n "${FAKE_GH_PRERELEASE:-}" ] && echo true || echo false)" \
    "$S/releases.json" > "$S/r.new" && mv "$S/r.new" "$S/releases.json"
  echo "https://github.invalid/example/example/releases/tag/$tag"
  exit 0
fi

[ "${args[0]:-}" = api ] || { echo "fake gh: unexpected call" >&2; exit 9; }
method=GET
path=""
for ((i = 1; i < ${#args[@]}; i++)); do
  case "${args[i]}" in
    -X) method="${args[i + 1]}"; i=$((i + 1)) ;;
    -H | --jq | -F | -f) i=$((i + 1)) ;;
    --paginate) ;;
    -*) ;;
    *) [ -n "$path" ] || path="${args[i]}" ;;
  esac
done
path="${path#repos/example/example/}"

case "$method $path" in
  "GET git/ref/tags/"*)
    tag="${path#git/ref/tags/}"
    sha="$(awk -v t="$tag" '$1 == t { print $2 }' "$S/tags")"
    [ -n "$sha" ] || { echo "gh: Not Found (HTTP 404)" >&2; exit 1; }
    jq -n --arg sha "$sha" '{object: {sha: $sha}}' | out ;;
  "GET releases?per_page=100") out < "$S/releases.json" ;;
  "GET releases/latest")
    tag="$(cat "$S/latest" 2>/dev/null || true)"
    [ -n "$tag" ] || { echo "gh: Not Found (HTTP 404)" >&2; exit 1; }
    jq -c --arg t "$tag" '.[] | select(.tag_name == $t and .draft == false)' "$S/releases.json" | out ;;
  "GET releases/assets/"*)
    cat "$S/assets/${path#releases/assets/}" ;;
  "GET releases/"*)
    r="$(find_release "${path#releases/}")"
    [ -n "$r" ] || { echo "gh: Not Found (HTTP 404)" >&2; exit 1; }
    out <<<"$r" ;;
  "PATCH releases/"*)
    # the body GitHub needs to make a draft public, as a real call would be refused without it
    for field in "draft=false" "prerelease=false" "make_latest=true"; do
      case " $* " in *" $field "*) ;; *) echo "fake gh: the PATCH body lacks $field" >&2; exit 9 ;; esac
    done
    [ -z "${FAKE_GH_PATCH_FAIL:-}" ] || { echo "gh: HTTP 500" >&2; exit 1; }
    rid="${path#releases/}"
    jq --argjson id "$rid" '(.[] | select(.id == $id) | .draft) = false | (.[] | select(.id == $id) | .prerelease) = false' "$S/releases.json" > "$S/r.new" && mv "$S/r.new" "$S/releases.json"
    tag="$(find_release "$rid" | jq -r .tag_name)"
    sha="$(find_release "$rid" | jq -r .target_commitish)"
    [ -z "${FAKE_GH_TAG_WRONG:-}" ] || sha="0000000000000000000000000000000000000000"
    echo "$tag $sha" >> "$S/tags"
    case "$*" in *make_latest=true*) [ -n "${FAKE_GH_PATCH_LIES:-}" ] || echo "$tag" > "$S/latest" ;; esac
    [ -z "${FAKE_GH_PATCH_THEN_ERROR:-}" ] || { echo "gh: HTTP 502" >&2; exit 1; } ;;
  "DELETE releases/"*)
    rid="${path#releases/}"
    jq --argjson id "$rid" 'map(select(.id != $id))' "$S/releases.json" > "$S/r.new" && mv "$S/r.new" "$S/releases.json" ;;
  *) echo "fake gh: unexpected api call: $method $path" >&2; exit 9 ;;
esac
