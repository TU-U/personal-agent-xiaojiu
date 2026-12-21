#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

port="${PORT:-4317}"
export no_proxy="127.0.0.1,localhost,::1${no_proxy:+,$no_proxy}${NO_PROXY:+,$NO_PROXY}"
export NO_PROXY="$no_proxy"

if curl -fsS --max-time 2 "http://127.0.0.1:$port/api/v1/health" >/dev/null 2>&1; then
  echo "拾光已经运行，请打开 http://localhost:$port"
  exit 0
fi

node_supported() {
  command -v node >/dev/null 2>&1 && node -e 'process.exit(Number(process.versions.node.split(".")[0]) < 24 ? 1 : 0)'
}
if ! node_supported && [ -s "${NVM_DIR:-$HOME/.nvm}/nvm.sh" ]; then
  source "${NVM_DIR:-$HOME/.nvm}/nvm.sh" --no-use
  nvm use --silent 24 || true
fi
if ! node_supported || ! command -v npm >/dev/null 2>&1; then
  echo '启动拾光需要 Node.js 24 或更新版本，以及 npm。' >&2
  exit 1
fi

if [ ! -f contracts/openapi.json ] && command -v git >/dev/null 2>&1; then
  submodule_status="$(git submodule status -- contracts 2>/dev/null || true)"
  if [[ "$submodule_status" == -* ]]; then git submodule update --init -- contracts; fi
fi
if [ ! -f contracts/openapi.json ] || [ ! -f contracts/generated/routes.mjs ]; then
  echo '缺少协议 Submodule，请按 docs/26-contract-governance-implementation.md 初始化 contracts 后再启动。'; exit 1
fi
if [ ! -x node_modules/.bin/tsc ] || [ ! -x node_modules/.bin/vite ]; then npm ci; fi
if [ ! -f dist/index.html ]; then npm run build; fi
node scripts/ensure-queue.mjs || true
source scripts/start-retrieval.sh
model_path='.local-model/qwen2.5-1.5b-instruct-q4_k_m.gguf'
model_pid=''
if [ ! -f server/ai/provider.local.mjs ] && [ -f "$model_path" ] && [ -x .local-model/llama-b10964/llama-server ] && [ "$(stat -c%s "$model_path")" = '1117320736' ]; then
  mkdir -p .data artifacts
  if [ ! -f .data/local-model-key ]; then node -e "require('fs').writeFileSync('.data/local-model-key',require('crypto').randomBytes(32).toString('hex'),{mode:0o600})"; fi
  if ! curl -fsS --max-time 2 http://127.0.0.1:4318/health >/dev/null 2>&1; then
    .local-model/llama-b10964/llama-server --model "$model_path" --host 127.0.0.1 --port 4318 --ctx-size 8192 --threads 6 --parallel 1 --alias qwen2.5-1.5b-instruct --api-key-file .data/local-model-key --no-webui > artifacts/local-model.log 2>&1 &
    model_pid=$!
  fi
  export LLM_BASE_URL='http://127.0.0.1:4318/v1'
  export LLM_MODEL='qwen2.5-1.5b-instruct'
  export LLM_API_KEY="$(cat .data/local-model-key)"
fi
trap 'if [ -n "$model_pid" ]; then kill "$model_pid" 2>/dev/null || true; fi' EXIT INT TERM
server_log_dir="${DATA_DIR:-.data}/logs"
mkdir -p "$server_log_dir"
node server/index.mjs 2>&1 | tee -a "$server_log_dir/server.log"
