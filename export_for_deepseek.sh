#!/bin/bash
set -euo pipefail

# ----------------------------------------------------------------------
# Configurações
# ----------------------------------------------------------------------
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"       # Diretório onde está o script (raiz)
PROJECT_DIR="${SCRIPT_DIR}"                       # Assumimos que é a raiz do repo
OUTPUT_DIR="${SCRIPT_DIR}/temp"
LATEST_FILE="${SCRIPT_DIR}/latest_context.txt"    # Arquivo fixo na raiz

TIMESTAMP=$(date +%Y%m%d_%H%M%S)
OUTPUT_FILE="${OUTPUT_DIR}/projeto_${TIMESTAMP}.txt"

mkdir -p "${OUTPUT_DIR}"

# === Geração da árvore de diretórios ===
generate_tree() {
    local dir="$1"
    if command -v tree &> /dev/null; then
        tree -I 'node_modules|dist|temp|logs|.git' --noreport --charset ascii -F "$dir"
    else
        # Fallback portável
        find "$dir" -type d \
            ! -path "*/node_modules/*" ! -path "*/dist/*" ! -path "*/temp/*" \
            ! -path "*/.git/*" ! -path "*/logs/*" \
            -print 2>/dev/null | sort | sed "s|$dir/||" | awk '
            BEGIN { print "." }
            {
                level = gsub("/","/",$0)
                indent = ""
                for (i=1; i<level; i++) indent = indent "│   "
                if (index($0,"/") == 0) printf "%s├── %s\n", indent, $0
                else {
                    split($0, parts, "/")
                    printf "%s├── %s\n", indent, parts[level]
                }
            }'
    fi
}

# === Gerar arquivo de saída ===
{
    echo "========== DIRETÓRIO ESTRUTURA =========="
    generate_tree "${PROJECT_DIR}"
    echo -e "\n"

    # Concatenar todos os arquivos relevantes
    find "${PROJECT_DIR}" \
        -type f \
        \( \
            -name "*.ts" -o -name "*.js" -o -name "*.json" -o -name "*.mjs" -o -name "*.md" \
            -o -name "*.yml" -o -name "*.yaml" \
            -o -name ".env" -o -name ".env.*" -o -name ".prettierrc" \
            -o -name "Dockerfile*" -o -name "*.sh" -o -name ".gitignore" \
        \) \
        ! -name "._*" \
        ! -path "*/node_modules/*" \
        ! -path "*/dist/*" \
        ! -path "*/temp/*" \
        ! -path "*/logs/*" \
        ! -path "*/.git/*" \
        ! -name "package-lock.json" \
        | sort \
        | while IFS= read -r file; do
            echo "========== ${file} =========="
            cat "${file}"
            echo -e "\n"
        done
} > "${OUTPUT_FILE}"

# Copiar para o arquivo fixo na raiz (sobrescrevendo)
cp "${OUTPUT_FILE}" "${LATEST_FILE}"

# ----------------------------------------------------------------------
# Mensagens de conclusão
# ----------------------------------------------------------------------
echo "✅ Projeto unificado salvo com timestamp em:"
echo "   ${OUTPUT_FILE}"
echo "✅ Cópia mais recente disponível como:"
echo "   ${LATEST_FILE}  (pronto para arrastar para o DeepSeek)"
